"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertButton } from "@/components/alerts/AlertButton";
import { FilterBar } from "@/components/FilterBar";
import { JobCard } from "@/components/JobCard";
import { NoMatches } from "@/components/NoMatches";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Pager } from "@/components/ui/pagination";
import { usePagedList } from "@/components/usePagedList";
import { countLabel, TERMS } from "@/lib/copy";
import { resolveLandingAlert, type AlertResolution } from "@/lib/alerts/homeTarget";
import { stateCodeForName, stateNameForCode } from "@/lib/facets";
import {
    filterJobs,
    formatShortDate,
    getDepartmentOptions,
    getJobLocationOptions,
    getOrgOptions,
    parseLandingStateParam,
    searchJobs,
    type ParsedStateParam,
} from "@/lib/jobFilterUtils";
import type { Job, JobFilterState } from "@/lib/jobTypes";
import type { LandingPage } from "@/lib/landingPages";

const NO_FILTERS: JobFilterState = { locations: [], search: "" };

function LandingStateParamSync({ onStateParam }: { onStateParam: (parsed: ParsedStateParam) => void }) {
    const searchParams = useSearchParams();
    useEffect(() => {
        onStateParam(parseLandingStateParam(new URLSearchParams(searchParams.toString())));
    }, [searchParams, onStateParam]);
    return null;
}

function setUrlStateParam(code: string | null) {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const current = url.searchParams.get("state");
    if (code === null && !url.searchParams.has("state")) return;
    if (code !== null && current === code && url.searchParams.getAll("state").length === 1) return;
    if (code === null) url.searchParams.delete("state");
    else url.searchParams.set("state", code);
    window.history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

interface LandingJobsProps {
    page: LandingPage;
    /** Valid landing pages used to resolve alert targets (including empty intersections). */
    alertPages?: LandingPage[];
    /** Already ranked by the server. */
    jobs: Job[];
    /** Logo paths keyed by the employer name on the job. */
    logos: Record<string, string>;
    /** From getToday() on the server. Working it out here could disagree with the cached page. */
    today: string;
    addedThisWeek: number;
    accent: string;
}

export function LandingJobs({ page, alertPages, jobs, logos, today, addedThisWeek, accent }: LandingJobsProps) {
    const { kind, path, name } = page;
    const [filters, setFilters] = useState(NO_FILTERS);
    const [invalidStateParam, setInvalidStateParam] = useState<string | null>(null);
    const lastUrlStateKey = useRef<string | null>(null);
    const pageStateCode = kind === "state" ? stateCodeForName(name) : null;

    const handleStateParam = useCallback((parsed: ParsedStateParam) => {
        const key = parsed.status === "none"
            ? ""
            : parsed.status === "valid"
                ? `v:${parsed.code}`
                : `i:${parsed.raw}`;
        if (lastUrlStateKey.current === key) return;
        lastUrlStateKey.current = key;

        if (parsed.status === "none") {
            setInvalidStateParam(null);
            if (kind !== "state") {
                setFilters((current) =>
                    current.locations.length > 0 ? { ...current, locations: [] } : current
                );
            }
            return;
        }

        if (parsed.status === "invalid") {
            setInvalidStateParam(parsed.raw);
            if (kind !== "state") {
                setFilters((current) =>
                    current.locations.length > 0 ? { ...current, locations: [] } : current
                );
            }
            return;
        }

        if (kind === "state") {
            setInvalidStateParam(parsed.code === pageStateCode ? null : parsed.code);
            return;
        }

        setInvalidStateParam(null);
        const locationValue = `state:${parsed.code}`;
        setFilters((current) =>
            current.locations.length === 1 && current.locations[0] === locationValue
                ? current
                : { ...current, locations: [locationValue] }
        );
    }, [kind, pageStateCode]);

    const update = (change: Partial<JobFilterState>) => setFilters((current) => ({ ...current, ...change }));
    const setSearch = useCallback(
        (search: string) => setFilters((current) => (current.search === search ? current : { ...current, search })),
        []
    );

    const clearAllFilters = () => {
        setFilters({ ...NO_FILTERS, org: undefined, department: undefined });
        setInvalidStateParam(null);
        lastUrlStateKey.current = "";
        setUrlStateParam(null);
    };

    const { matches, controls } = useMemo(() => {
        const searched = searchJobs(jobs, filters.search);
        const without = (key: keyof JobFilterState) => filterJobs(searched, filters, key);
        const field = { key: "department" as const, ...TERMS.field, options: getDepartmentOptions(without("department")) };
        const location = { key: "locations" as const, placeholder: "Location", noun: "location", multiple: true, groups: getJobLocationOptions(without("locations")) };
        const employer = { key: "org" as const, ...TERMS.employer, options: getOrgOptions(without("org")) };
        return {
            matches: invalidStateParam !== null ? [] : filterJobs(searched, filters),
            // A page about one field doesn't need a field filter, and so on.
            controls: { field: [location, employer], state: [field, employer], employer: [field, location] }[kind],
        };
    }, [jobs, filters, kind, invalidStateParam]);

    const singleStateName = filters.locations.length === 1 && filters.locations[0].startsWith("state:")
        ? stateNameForCode(filters.locations[0].slice("state:".length))
        : null;

    const hasActiveFilters =
        invalidStateParam !== null ||
        filters.locations.length > 0 ||
        Boolean(filters.department) ||
        Boolean(filters.org) ||
        Boolean(filters.search);
    const { page: pageNumber, pageCount, items, goToPage } = usePagedList(matches);
    const newest = jobs.map((job) => job.job_posting_date ?? "").sort().at(-1);

    const alertResolution = useMemo<AlertResolution>(() => {
        if (invalidStateParam !== null) {
            const detail = invalidStateParam
                ? kind === "state"
                    ? `state "${invalidStateParam}" conflicts with ${name}`
                    : `state "${invalidStateParam}"`
                : "empty state filter";
            return {
                status: "unsupported",
                unsupported: [detail],
                reason: invalidStateParam
                    ? `The state filter "${invalidStateParam}" can't be applied here. Clear filters to choose an alert.`
                    : "The state filter is empty. Clear filters to choose an alert.",
                alternatives: [],
            };
        }
        return resolveLandingAlert(page, filters, alertPages ?? [page], { matchCount: matches.length });
    }, [alertPages, filters, invalidStateParam, kind, matches.length, name, page]);

    const renderControl = ({ key, ...props }: (typeof controls)[number]) => {
        const value = filters[key];
        const selected = Array.isArray(value) ? value : value ? [value] : [];
        const onChange = (next: string[]) => {
            if (key === "locations") {
                setInvalidStateParam(null);
                const nextCode = next.length === 1 && next[0].startsWith("state:")
                    ? next[0].slice("state:".length).toUpperCase()
                    : null;
                lastUrlStateKey.current = nextCode ? `v:${nextCode}` : "";
                setUrlStateParam(nextCode);
                update({ locations: next });
            } else {
                update({ [key]: next[0] });
            }
        };
        return <Combobox key={key} {...props} selected={selected} onChange={onChange} />;
    };

    const summary = invalidStateParam !== null
        ? "0 jobs match"
        : hasActiveFilters
            ? kind === "field" && singleStateName && !filters.org && !filters.search
                ? `${countLabel(matches.length, `${name.toLowerCase()} job`, `${name.toLowerCase()} jobs`)} in ${singleStateName}`
                : countLabel(matches.length, "job matches", "jobs match")
            : `${addedThisWeek.toLocaleString("en-US")} added this week`;

    return (
        <section id="jobs" aria-labelledby="jobs-heading" className="scroll-mt-20">
            {/* Focused by usePagedList after a page change. */}
            <h2 id="jobs-heading" tabIndex={-1} className="sr-only outline-none">Jobs</h2>
            <Suspense fallback={null}>
                <LandingStateParamSync onStateParam={handleStateParam} />
            </Suspense>

            <FilterBar
                subject="jobs"
                searchLabel="Search jobs by title or skill"
                searchPlaceholder="Title or skill"
                searchQuery={filters.search}
                onSearchChange={setSearch}
                filters={controls.map(renderControl)}
                summary={summary}
                detail={!hasActiveFilters && newest && `Newest ${formatShortDate(newest)}`}
                action={
                    <AlertButton
                        pagePath={`/jobs/${page.path}`}
                        resolution={alertResolution}
                        accent={accent}
                        onClearFilters={hasActiveFilters ? clearAllFilters : undefined}
                    />
                }
                onClear={hasActiveFilters ? clearAllFilters : undefined}
            />

            <div className="mt-4 flex flex-col gap-4">
                {invalidStateParam !== null ? (
                    <div role="alert" className="rounded-card border border-amber-200 bg-amber-50 px-5 py-8 text-center text-base text-ink">
                        <p className="font-semibold">
                            {invalidStateParam
                                ? kind === "state"
                                    ? `State filter "${invalidStateParam}" doesn't match this ${name} page.`
                                    : `Unknown state filter "${invalidStateParam}".`
                                : "Missing state value in the URL filter."}
                        </p>
                        <p className="mt-1">No jobs are shown so unrelated results aren&apos;t mixed in.</p>
                        <Button variant="outline" onClick={clearAllFilters} className="mt-4">Clear filters</Button>
                    </div>
                ) : matches.length === 0 ? (
                    <NoMatches subject="jobs" />
                ) : (
                    <ul className="flex flex-col gap-2.5">
                        {items.map((job) => (
                            <JobCard
                                key={job.job_id}
                                job={job}
                                logoUrl={logos[job.org ?? ""] ?? null}
                                today={today}
                                source={`jobs/${path}`}
                                showEmployer={kind !== "employer"}
                                showField={kind !== "field"}
                            />
                        ))}
                    </ul>
                )}
                <Pager page={pageNumber} pageCount={pageCount} onChange={goToPage} />
            </div>
        </section>
    );
}
