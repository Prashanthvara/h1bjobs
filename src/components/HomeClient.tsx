"use client"

import { Suspense, useCallback, useMemo, useState, type ReactNode } from "react";
import { AlertButton } from "@/components/alerts/AlertButton";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Hero } from "@/components/Hero";
import { ExploreTabs } from "@/components/ExploreTabs";
import { FilterBar } from "@/components/FilterBar";
import { JobsList } from "@/components/JobsList";
import { JobUrlFilters } from "@/components/JobUrlFilters";
import { useAffinityProfile } from "@/components/useAffinityProfile";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { resolveHomeAlert } from "@/lib/alerts/homeTarget";
import type { CompanySummary } from "@/lib/companyTypes";
import type { Job, JobDateRange, JobFilterState } from "@/lib/jobTypes";
import {
	filterJobs,
	filterJobsByDateRange,
	formatJobDate,
	getDateRangeOptions,
	getDepartmentOptions,
	getJobLocationOptions,
	getKeywordOptions,
	getOrgOptions,
	parseJobDate,
	searchJobs,
} from "@/lib/jobFilterUtils";
import { hasActiveJobFilters, rankJobs, resolveRankingOptions } from "@/lib/jobRanking";
import { recordAffinitySignal } from "@/lib/jobAffinity";
import type { JobUrlFilterValues } from "@/lib/jobUrlFilters";
import { getLandingPages } from "@/lib/landingPages";
import { cn } from "@/lib/utils";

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

	// Returning the same object for a no-op change avoids re-ranking, which would reset the page number.
	const update = useCallback((change: Partial<JobFilterState>) => {
		setFilters((current) => {
			const keys = Object.keys(change) as Array<keyof JobFilterState>;
			return keys.every((key) => current[key] === change[key]) ? current : { ...current, ...change };
		});
	}, []);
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

	return (
		<div className="min-h-screen bg-white font-sans text-slate-900">
			<Header />
			<main className="flex flex-col items-center w-full">
				<Suspense fallback={null}>
					<JobUrlFilters onFilters={applyUrlFilters} />
				</Suspense>

				<Hero
					title="Your Alternative Path to H1B Sponsorship"
					subtitle="Bring your skills to America's top universities, research institutes, and non-profits. Get your H1B sponsored while making a real-world impact."
				>
					<ExploreTabs active="jobs" jobCount={visaJobCount} companyCount={companyCount} />
				</Hero>

				<FilterBar
					subject="jobs"
					searchPlaceholder="Search by title, org, or skill..."
					searchQuery={filters.search}
					onSearchChange={setSearch}
					stacked
					filters={[
						{
							placeholder: "Location",
							noun: "location",
							width: "w-[160px]",
							multiple: true,
							groups: options.locations,
							selected: filters.locations,
							onChange: (locations) => {
								update({ locations });
								locations.forEach((value) =>
									recordAffinitySignal("locations", value.slice(value.indexOf(":") + 1))
								);
							},
						},
						{ placeholder: "Employer", noun: "employer", width: "w-[180px]", ...bind("org") },
						{ placeholder: "Skills", noun: "skill", width: "w-[160px]", ...bind("keyword") },
						{ placeholder: "Department", noun: "department", width: "w-[160px]", ...bind("department") },
					]}
					extraFilter={(width) => (
						<Select
							value={filters.dateRange ?? "any"}
							onValueChange={(value) =>
								update({ dateRange: value === "any" ? undefined : (value as JobDateRange) })
							}
						>
							<SelectTrigger className={cn("h-10 w-[150px] border-gray-200 text-sm font-medium", width)}>
								<SelectValue placeholder="Date posted" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="any">Any time</SelectItem>
								{options.dateRange.map(({ value, label }) => (
									<SelectItem key={value} value={value}>{label}</SelectItem>
								))}
							</SelectContent>
						</Select>
					)}
					summary={<Freshness jobs={searchedJobs} today={today} />}
					action={
						<AlertButton
							resolution={alertResolution}
							accent="#0A0A0A"
							onClearFilters={hasFilters ? () => setFilters(NO_FILTERS) : undefined}
						/>
					}
					onClear={hasActiveJobFilters(filters) ? () => setFilters(NO_FILTERS) : undefined}
				/>

				<div id="jobs" className="w-full max-w-7xl mx-auto px-7 md:px-10 lg:px-[150px] pb-20 scroll-mt-4">
					<div className="border-b border-gray-200 mb-4"></div>
					<JobsList jobs={rankedJobs} companies={companies} today={today} />
				</div>
				{browse}
			</main>
			<Footer />
		</div>
	);
}

function Freshness({ jobs, today }: { jobs: Job[]; today: string }) {
	const added = filterJobsByDateRange("24h", jobs, today).length;
	const latest = Math.max(...jobs.map((job) => parseJobDate(job.job_posting_date)?.getTime() ?? 0));

	return (
		<div className="flex flex-col gap-x-1.5 font-medium text-black sm:flex-row sm:items-center">
			{added > 0 && (
				<>
					<span className="text-green-700">{added} added yesterday</span>
					<span aria-hidden className="hidden text-gray-300 sm:inline">·</span>
				</>
			)}
			{latest > 0 && <span className="text-gray-500">Updated {formatJobDate(new Date(latest))}</span>}
		</div>
	);
}
