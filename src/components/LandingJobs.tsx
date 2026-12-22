"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal } from "lucide-react";
import { AlertButton } from "@/components/alerts/AlertButton";
import { ExternalLink } from "@/components/ExternalLink";
import { getPageLinks, PAGE_SIZE } from "@/components/JobsList";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboboxProps } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { resolveLandingAlert, type AlertResolution } from "@/lib/alerts/homeTarget";
import { splitList, stateCodeForName, stateNameForCode } from "@/lib/facets";
import {
    filterJobs,
    getDepartmentOptions,
    getJobLocationOptions,
    getOrgOptions,
    normalizeJobLocations,
    parseJobDate,
    parseLandingStateParam,
    searchJobs,
    type ParsedStateParam,
} from "@/lib/jobFilterUtils";
import type { Job, JobFilterState } from "@/lib/jobTypes";
import type { LandingPage } from "@/lib/landingPages";
import { trackApply } from "@/lib/trackApply";
import { cn } from "@/lib/utils";

const NO_FILTERS: JobFilterState = { locations: [], search: "" };
const APPLY = "h-11 w-24 xl:h-[38px] xl:w-[84px] shrink-0 rounded-lg bg-[#0A0A0A] text-[15px] xl:text-sm font-bold text-white hover:bg-gray-800";

function shortDate(value: string | null) {
    const date = parseJobDate(value);
    return date && new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date).replace(" ", "\u00a0");
}

function shortLocation(location: Job["location"]) {
    const [first, ...rest] = normalizeJobLocations(location);
    return first && (rest.length ? `${first} +${rest.length} more` : first);
}

interface LandingJobCardProps {
    job: Job;
    logo?: string;
    page: string;
    /** Off on an employer's own page, where every card would repeat the same name and logo. */
    showEmployer: boolean;
}

function LandingJobCard({ job, logo, page, showEmployer }: LandingJobCardProps) {
    const org = job.org || "Employer not listed";
    const place = [shortLocation(job.location), shortDate(job.job_posting_date)].filter(Boolean).join(" · ");
    const skills = splitList(job.keywords).slice(0, 4).join(", ");

    return (
        <li
            className={cn(
                "grid items-start xl:items-center gap-x-3 gap-y-3.5 xl:gap-x-4 rounded-xl border border-[#E8E8E8] p-4 xl:px-5 xl:py-[18px]",
                showEmployer
                    ? "grid-cols-[44px_minmax(0,1fr)] xl:grid-cols-[52px_minmax(0,1fr)_auto]"
                    : "grid-cols-1 xl:grid-cols-[minmax(0,1fr)_auto]"
            )}
        >
            {showEmployer && <div className="flex size-11 xl:size-[52px] items-center justify-center overflow-hidden rounded-lg border border-[#E8E8E8] bg-white">
                {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- small local files; next/image would run the Worker for each
                    <img src={logo} alt="" width={44} height={44} loading="lazy" className="size-9 xl:size-11 object-contain" />
                ) : (
                    <span className="text-lg font-bold text-indigo-900">{org.charAt(0).toUpperCase()}</span>
                )}
            </div>}
            <div className="min-w-0">
                <h3 className="text-lg font-semibold leading-[23px] xl:leading-6 text-[#0A0A0A]">{job.job_title || "Job title not listed"}</h3>
                <p className={cn("mt-0.5 xl:mt-1.5 text-[15px] leading-5 text-[#0A0A0A]", !showEmployer && "hidden xl:block")}>
                    {showEmployer && org}
                    {place && <span className="hidden xl:inline">{showEmployer && " · "}{place}</span>}
                </p>
                {skills && <p className="mt-1.5 hidden xl:block text-sm text-gray-600">{skills}</p>}
            </div>
            <div className="col-span-full xl:col-span-1 flex items-center justify-between gap-3">
                <span className="xl:hidden text-[15px] text-gray-600">{place}</span>
                <ExternalLink
                    href={job.url ?? ""}
                    onClick={() => trackApply(page)}
                    aria-label={`Apply: ${job.job_title ?? "job"} at ${org}`}
                    className={cn(APPLY, "ml-auto inline-flex items-center justify-center transition-colors")}
                    fallback={<Button disabled className={cn(APPLY, "ml-auto")}>Apply</Button>}
                >
                    Apply
                </ExternalLink>
            </div>
        </li>
    );
}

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
    addedThisWeek: number;
    accent: string;
    tint: string;
}

export function LandingJobs({ page, alertPages, jobs, logos, addedThisWeek, accent, tint }: LandingJobsProps) {
    const { kind, path, name } = page;
    const [filters, setFilters] = useState(NO_FILTERS);
    const [invalidStateParam, setInvalidStateParam] = useState<string | null>(null);
    const [pageNumber, setPageNumber] = useState(1);
    const [filtersOpen, setFiltersOpen] = useState(false);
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
            setPageNumber(1);
            return;
        }

        if (parsed.status === "invalid") {
            setInvalidStateParam(parsed.raw);
            if (kind !== "state") {
                setFilters((current) =>
                    current.locations.length > 0 ? { ...current, locations: [] } : current
                );
            }
            setPageNumber(1);
            return;
        }

        if (kind === "state") {
            setInvalidStateParam(parsed.code === pageStateCode ? null : parsed.code);
            setPageNumber(1);
            return;
        }

        setInvalidStateParam(null);
        const locationValue = `state:${parsed.code}`;
        setFilters((current) =>
            current.locations.length === 1 && current.locations[0] === locationValue
                ? current
                : { ...current, locations: [locationValue] }
        );
        setPageNumber(1);
    }, [kind, pageStateCode]);

    const update = (change: Partial<JobFilterState>) => {
        setFilters((current) => ({ ...current, ...change }));
        setPageNumber(1);
    };

    const clearAllFilters = () => {
        setFilters({ ...NO_FILTERS, org: undefined, department: undefined });
        setInvalidStateParam(null);
        lastUrlStateKey.current = "";
        setPageNumber(1);
        setUrlStateParam(null);
    };

    const { matches, controls } = useMemo(() => {
        const searched = searchJobs(jobs, filters.search);
        const without = (key: keyof JobFilterState) => filterJobs(searched, filters, key);
        const field = { key: "department" as const, placeholder: "Field", noun: "field", options: getDepartmentOptions(without("department")) };
        const location = { key: "locations" as const, placeholder: "Location", noun: "location", multiple: true, groups: getJobLocationOptions(without("locations")) };
        const employer = { key: "org" as const, placeholder: "Employer", noun: "employer", options: getOrgOptions(without("org")) };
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
    const filtered = hasActiveFilters || matches.length !== jobs.length;
    const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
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

    const goTo = (next: number) => {
        setPageNumber(next);
        document.getElementById("jobs")?.scrollIntoView({ behavior: "smooth" });
    };

    const renderControl = ({ key, ...props }: (typeof controls)[number]) => {
        const value = filters[key];
        const combobox: ComboboxProps = {
            ...props,
            selected: Array.isArray(value) ? value : value ? [value] : [],
            onChange: (next) => {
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
            },
        };
        return <Combobox key={key} {...combobox} className="h-[46px] xl:h-11 xl:w-[150px] rounded-lg border-gray-300 text-[15px] font-medium text-[#0A0A0A] shadow-none" />;
    };

    const countLabel = invalidStateParam !== null
        ? "0 jobs match"
        : filtered
            ? kind === "field" && singleStateName && !filters.org && !filters.search
                ? `${matches.length.toLocaleString("en-US")} ${name.toLowerCase()} ${matches.length === 1 ? "job" : "jobs"} in ${singleStateName}`
                : `${matches.length.toLocaleString("en-US")} ${matches.length === 1 ? "job matches" : "jobs match"}`
            : `${addedThisWeek.toLocaleString("en-US")} added this week`;

    return (
        <section id="jobs" aria-labelledby="jobs-heading" className="scroll-mt-20">
            <h2 id="jobs-heading" className="sr-only">Jobs</h2>
            <Suspense fallback={null}>
                <LandingStateParamSync onStateParam={handleStateParam} />
            </Suspense>

            <div role="search" aria-label="Filter jobs" className="flex flex-wrap xl:flex-nowrap gap-2">
                <div className="relative flex-1">
                    <Search aria-hidden className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-gray-600" />
                    <Input
                        aria-label="Search by title or skill"
                        placeholder="Title or skill"
                        value={filters.search}
                        onChange={(event) => update({ search: event.target.value })}
                        // 16px on phones: iOS zooms the page when a smaller field is focused.
                        className="h-[46px] xl:h-11 rounded-lg border-gray-300 pl-10 text-base xl:text-[15px] placeholder:text-gray-600"
                    />
                </div>
                <Button
                    variant="outline"
                    aria-expanded={filtersOpen}
                    onClick={() => setFiltersOpen(!filtersOpen)}
                    className="h-[46px] rounded-lg border-gray-300 text-base xl:hidden"
                >
                    <SlidersHorizontal aria-hidden className="mr-1.5 size-4" />
                    Filters
                </Button>
                <div className={cn("w-full xl:w-auto flex-col xl:flex-row gap-2 xl:flex", filtersOpen ? "flex" : "hidden")}>
                    {controls.map(renderControl)}
                </div>
            </div>

            <div className="mt-4 xl:mt-5 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 text-[15px] leading-5">
                <div className="flex min-w-0 flex-1 flex-col items-start gap-x-4 sm:flex-row sm:items-center sm:justify-between">
                    <p aria-live="polite" className="font-semibold text-[#0A0A0A]">
                        {countLabel}
                    </p>
                    {filtered ? (
                        <button type="button" onClick={clearAllFilters} className="py-2 font-semibold hover:underline" style={{ color: accent }}>
                            Clear filters
                        </button>
                    ) : (
                        newest && <p className="text-gray-600">Newest {shortDate(newest)}</p>
                    )}
                </div>
                <AlertButton pagePath={`/jobs/${page.path}`} resolution={alertResolution} accent={accent} onClearFilters={hasActiveFilters ? clearAllFilters : undefined} />
            </div>

            {invalidStateParam !== null ? (
                <div role="alert" className="mt-5 rounded-xl border border-amber-300 bg-amber-50 px-5 py-8 text-center text-[15px] text-amber-950">
                    <p className="font-semibold">
                        {invalidStateParam
                            ? kind === "state"
                                ? `State filter "${invalidStateParam}" doesn't match this ${name} page.`
                                : `Unknown state filter "${invalidStateParam}".`
                            : "Missing state value in the URL filter."}
                    </p>
                    <p className="mt-1 text-amber-900">
                        No jobs are shown so unrelated results aren&apos;t mixed in.
                    </p>
                    <button type="button" onClick={clearAllFilters} className="mt-3 min-h-11 font-semibold underline" style={{ color: accent }}>
                        Clear filters
                    </button>
                </div>
            ) : matches.length === 0 ? (
                <p className="mt-5 rounded-xl border border-[#E8E8E8] px-5 py-12 text-center text-[15px] text-gray-600">
                    No jobs match. Try a broader search or clear your filters.
                </p>
            ) : (
                <ul className="mt-4 xl:mt-5 flex flex-col gap-2.5 xl:gap-2">
                    {matches.slice((pageNumber - 1) * PAGE_SIZE, pageNumber * PAGE_SIZE).map((job) => (
                        <LandingJobCard key={job.job_id} job={job} logo={logos[job.org ?? ""]} page={`jobs/${path}`} showEmployer={kind !== "employer"} />
                    ))}
                </ul>
            )}

            {pageCount > 1 && (
                <nav aria-label="Pages of jobs" className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[15px]">
                    <ol className="flex items-center gap-1">
                        {getPageLinks(pageNumber, pageCount).map((link, index) => (
                            <li key={`${link}-${index}`}>
                                {link === null ? (
                                    <span aria-hidden className="flex w-5 sm:w-6 justify-center text-gray-600">…</span>
                                ) : (
                                    <button
                                        type="button"
                                        aria-label={`Page ${link}`}
                                        aria-current={link === pageNumber ? "page" : undefined}
                                        onClick={() => goTo(link)}
                                        className={cn("size-9 sm:size-10 rounded-lg text-[#0A0A0A]", link === pageNumber ? "font-bold" : "font-medium hover:bg-gray-100")}
                                        style={link === pageNumber ? { backgroundColor: tint } : undefined}
                                    >
                                        {link}
                                    </button>
                                )}
                            </li>
                        ))}
                    </ol>
                    {pageNumber < pageCount && (
                        <button type="button" onClick={() => goTo(pageNumber + 1)} className="h-11 font-semibold hover:underline" style={{ color: accent }}>
                            Next page
                        </button>
                    )}
                </nav>
            )}
        </section>
    );
}
