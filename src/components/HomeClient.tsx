"use client"

import { Suspense, useCallback, useMemo, useState } from "react";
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
	today: string;
	initialJobs: Job[];
	visaJobCount: number | null;
	companies: CompanySummary[];
	companyCount: number | null;
}

const NO_FILTERS: JobFilterState = { locations: [], search: "" };

const FACETS = { org: "orgs", keyword: "keywords", department: "departments" } as const;

export function HomeClient({ today, initialJobs, visaJobCount, companies, companyCount }: HomeClientProps) {
	const [filters, setFilters] = useState(NO_FILTERS);
	const affinity = useAffinityProfile();
	const hasFilters = hasActiveJobFilters(filters);
	const pages = useMemo(() => process.env.NEXT_PUBLIC_ALERTS_ENABLED === "true" && hasFilters
		? getLandingPages(filterJobsByDateRange("30d", initialJobs, today))
		: [], [hasFilters, initialJobs, today]);

	const update = useCallback(
		(change: Partial<JobFilterState>) => setFilters((current) => changeHomeFilters(current, change)),
		[]
	);
	const setSearch = useCallback((search: string) => update({ search }), [update]);
	const applyUrlFilters = useCallback(
		({ org, dateRange }: JobUrlFilterValues) => update({ org, dateRange }),
		[update]
	);

	const searchedJobs = useMemo(() => searchJobs(initialJobs, filters.search), [initialJobs, filters.search]);

	const rankedJobs = useMemo(() => {
		const matches = filterJobs(searchedJobs, filters, undefined, today);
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
				title="H-1B Cap-Exempt Jobs"
				intro={`${countLabel(initialJobs.length, "open job", "open jobs")} at ${companyCount === null ? "" : `${companyCount} `}universities, hospitals and nonprofits that can sponsor your H-1B at any time of year, with no lottery.`}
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
					<h2 id="jobs-heading" tabIndex={-1} className="sr-only outline-none">Latest H-1B cap-exempt jobs</h2>
					<JobsList jobs={rankedJobs} companies={companies} today={today} />
				</Container>
			</section>
		</>
	);
}
