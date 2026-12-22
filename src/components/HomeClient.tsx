"use client"

import { Suspense, useCallback, useMemo, useState, type ReactNode } from "react";
import { AlertButton } from "@/components/alerts/AlertButton";
import { Container } from "@/components/Container";
import { ExploreTabs } from "@/components/ExploreTabs";
import { FilterBar } from "@/components/FilterBar";
import { JobsList } from "@/components/JobsList";
import { PageHeader } from "@/components/PageHeader";
import { JobUrlFilters } from "@/components/JobUrlFilters";
import { useAffinityProfile } from "@/components/useAffinityProfile";
import { Combobox } from "@/components/ui/combobox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { resolveHomeAlert } from "@/lib/alerts/homeTarget";
import type { CompanySummary } from "@/lib/companyTypes";
import { countLabel, TERMS } from "@/lib/copy";
import type { Job, JobDateRange, JobFilterState } from "@/lib/jobTypes";
import {
	changeHomeFilters,
	filterJobs,
	filterJobsByDateRange,
	formatJobDate,
	getDateRangeOptions,
	getDepartmentOptions,
	getJobLocationOptions,
	getKeywordOptions,
	getOrgOptions,
	HOME_DATE_RANGE,
	parseJobDate,
	searchJobs,
} from "@/lib/jobFilterUtils";
import { hasActiveJobFilters, rankJobs, resolveRankingOptions } from "@/lib/jobRanking";
import { recordAffinitySignal } from "@/lib/jobAffinity";
import type { JobUrlFilterValues } from "@/lib/jobUrlFilters";
import { getLandingPages } from "@/lib/landingPages";

interface HomeClientProps {
	/** From getToday() on the server. Working it out here could disagree with the cached page. */
	today: string;
	/** Already ranked by the server. */
	initialJobs: Job[];
	/** null when the count query failed, never an implicit 0. */
	visaJobCount: number | null;
	companies: CompanySummary[];
	companyCount: number | null;
	/** Links to the landing pages, shown below the jobs. */
	browse?: ReactNode;
}

const NO_FILTERS: JobFilterState = { locations: [], search: "" };

const FACETS = { org: "orgs", keyword: "keywords", department: "departments" } as const;

export function HomeClient({ today, initialJobs, visaJobCount, companies, companyCount, browse }: HomeClientProps) {
	const [filters, setFilters] = useState(NO_FILTERS);
	const affinity = useAffinityProfile();
	const hasFilters = hasActiveJobFilters(filters);
	// Skip the 30-day page lookup for unfiltered (all-jobs) requests.
	const pages = useMemo(() => process.env.NEXT_PUBLIC_ALERTS_ENABLED === "true" && hasFilters
		? getLandingPages(filterJobsByDateRange("30d", initialJobs, today))
		: [], [hasFilters, initialJobs, today]);

	const update = useCallback(
		(change: Partial<JobFilterState>) => setFilters((current) => changeHomeFilters(current, change)),
		[]
	);
	const setSearch = useCallback((search: string) => update({ search }), [update]);
	// Both keys are always passed, so navigating to a URL without them clears the filters.
	const applyUrlFilters = useCallback(
		({ org, dateRange }: JobUrlFilterValues) => update({ org, dateRange }),
		[update]
	);

	const searchedJobs = useMemo(() => searchJobs(initialJobs, filters.search), [initialJobs, filters.search]);

	const rankedJobs = useMemo(() => {
		const matches = filterJobs(searchedJobs, filters, undefined, today);
		// The server already ranked the unfiltered feed, so most visits skip this.
		if (!affinity && !hasActiveJobFilters(filters)) return matches;
		return rankJobs(matches, { ...resolveRankingOptions(filters), affinity });
	}, [affinity, searchedJobs, filters, today]);

	const options = useMemo(
		() => ({
			locations: getJobLocationOptions(filterJobs(searchedJobs, filters, "locations", today)),
			org: getOrgOptions(filterJobs(searchedJobs, filters, "org", today)),
			keyword: getKeywordOptions(filterJobs(searchedJobs, filters, "keyword", today)),
			department: getDepartmentOptions(filterJobs(searchedJobs, filters, "department", today)),
			dateRange: getDateRangeOptions(filterJobs(searchedJobs, filters, "dateRange"), today),
		}),
		[searchedJobs, filters, today]
	);

	// Only explicit choices are remembered: never search text, cleared filters, or ?org= links.
	const bind = (key: keyof typeof FACETS) => {
		const value = filters[key];
		return {
			options: options[key],
			selected: value ? [value] : [],
			onChange: ([next]: string[]) => {
				update({ [key]: next });
				if (next) recordAffinitySignal(FACETS[key], next);
			},
		};
	};

	const alertResolution = useMemo(
		() => resolveHomeAlert(filters, pages, { matchCount: rankedJobs.length }),
		[filters, pages, rankedJobs.length]
	);

	const dateRange = filters.dateRange ?? HOME_DATE_RANGE;
	const clearFilters = hasFilters ? () => setFilters(NO_FILTERS) : undefined;
	const added = filterJobsByDateRange("24h", searchedJobs, today).length;
	const latest = Math.max(...searchedJobs.map((job) => parseJobDate(job.job_posting_date)?.getTime() ?? 0));

	return (
		<>
			<Suspense fallback={null}>
				<JobUrlFilters onFilters={applyUrlFilters} />
			</Suspense>

			<PageHeader
				title="Your Alternative Path to H-1B Sponsorship"
				intro="Bring your skills to America's top universities, research institutes, and non-profits. Get your H-1B sponsored while making a real-world impact."
			>
				<ExploreTabs active="jobs" jobCount={visaJobCount} companyCount={companyCount} />
			</PageHeader>

			<Container className="pb-4">
				<FilterBar
					subject="jobs"
					searchLabel="Search jobs by title, employer or skill"
					searchPlaceholder="Title, employer or skill"
					searchQuery={filters.search}
					onSearchChange={setSearch}
					filters={
						<>
							<Combobox
								placeholder="Location"
								noun="location"
								multiple
								groups={options.locations}
								selected={filters.locations}
								onChange={(locations) => {
									update({ locations });
									locations.forEach((value) =>
										recordAffinitySignal("locations", value.slice(value.indexOf(":") + 1))
									);
								}}
							/>
							<Combobox {...TERMS.employer} {...bind("org")} />
							<Combobox placeholder="Skills" noun="skill" {...bind("keyword")} />
							<Combobox {...TERMS.field} {...bind("department")} />
							<Select value={dateRange} onValueChange={(value) => update({ dateRange: value as JobDateRange })}>
								{/* Any narrower would cut off "Last 24 hours" on tablets. */}
								<SelectTrigger aria-label="Date posted" className="md:min-w-34!">
									<SelectValue>{options.dateRange.find(({ value }) => value === dateRange)?.label}</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{options.dateRange.map(({ value, label, count }) => (
										<SelectItem key={value} value={value}>{`${label} (${count.toLocaleString("en-US")})`}</SelectItem>
									))}
								</SelectContent>
							</Select>
						</>
					}
					summary={
						hasFilters
							? countLabel(rankedJobs.length, "job matches", "jobs match")
							: added > 0 && <span className="text-success">{added} added yesterday</span>
					}
					detail={!hasFilters && latest > 0 && `Updated ${formatJobDate(new Date(latest))}`}
					action={<AlertButton resolution={alertResolution} accent="#0A0A0A" onClearFilters={clearFilters} />}
					onClear={clearFilters}
				/>
			</Container>

			<section id="jobs" aria-labelledby="jobs-heading" className="scroll-mt-20">
				<Container className="pb-20">
					{/* Focused by usePagedList after a page change. */}
					<h2 id="jobs-heading" tabIndex={-1} className="sr-only outline-none">Jobs</h2>
					<JobsList jobs={rankedJobs} companies={companies} today={today} />
				</Container>
			</section>
			{browse}
		</>
	);
}
