import type { Job, JobDateRange, JobFilterState } from "./jobTypes";
import {
	countedOptions,
	countValues,
	locationGroups,
	parseStateCode,
	splitList,
	stateNameForCode,
	type FacetOption,
} from "./facets";
import { normalizeOrgName, pickOrgRepresentatives } from "./orgName";
import { daysBefore, getToday } from "./today";

export function normalizeJobLocations(location: Job["location"]): string[] {
	// A bare string is one location ("Ann Arbor, MI"), not a comma-separated list.
	return splitList(typeof location === "string" ? [location] : location);
}

export function parseJobDate(value?: string | null): Date | null {
	if (!value) return null;

	if (value.includes("T")) {
		const parsed = new Date(value);
		return Number.isNaN(parsed.getTime()) ? null : parsed;
	}

	const [year, month, day, ...rest] = value.split("-").map(Number);
	return year && month && day && rest.length === 0 ? new Date(year, month - 1, day) : null;
}

export function formatJobDate(date: Date): string {
	return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
}

/** "Dec 21", kept on one line. Null when the date is missing or unreadable. */
export function formatShortDate(value: string | null): string | null {
	const date = parseJobDate(value);
	return date && new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date).replace(" ", "\u00a0");
}

/** Posted today or yesterday. */
export function isNewJob(posted: string | null, today: string): boolean {
	return posted !== null && posted <= today && posted >= daysBefore(today, 1);
}

export function getJobLocationOptions(jobs: Job[]) {
	return locationGroups(jobs.map((job) => normalizeJobLocations(job.location)), true);
}

export function getKeywordOptions(jobs: Job[]) {
	return countedOptions(jobs.flatMap((job) => splitList(job.keywords)));
}

export function getDepartmentOptions(jobs: Job[]) {
	return countedOptions(jobs.flatMap((job) => splitList(job.department)));
}

/** Groups by normalized name so each option's count matches what filterJobsByOrg returns. */
export function getOrgOptions(jobs: Job[]): FacetOption[] {
	const representatives = pickOrgRepresentatives(jobs.map((job) => job.org));
	return [...countValues(jobs.map((job) => normalizeOrgName(job.org)).filter(Boolean))]
		.map(([key, count]) => {
			const label = representatives.get(key) ?? key;
			return { value: label, label, count };
		})
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

const DATE_RANGES: Record<JobDateRange, { label: string; daysBack: number }> = {
	"24h": { label: "Last 24 hours", daysBack: 1 },
	"7d": { label: "Last 7 days", daysBack: 6 },
	"30d": { label: "Last 30 days", daysBack: 29 },
};

export function isJobDateRange(value: string): value is JobDateRange {
	return Object.keys(DATE_RANGES).includes(value);
}

export function getDateRangeOptions(jobs: Job[], today: string) {
	return (Object.keys(DATE_RANGES) as JobDateRange[]).map((value) => ({
		value,
		label: DATE_RANGES[value].label,
		count: filterJobsByDateRange(value, jobs, today).length,
	}));
}

export function filterJobsByDateRange<T extends Pick<Job, "job_posting_date">>(
	range: JobDateRange | undefined,
	jobs: T[],
	today = getToday()
): T[] {
	if (!range) return jobs;

	const cutoff = daysBefore(today, DATE_RANGES[range].daysBack);
	return jobs.filter((job) => job.job_posting_date !== null && job.job_posting_date >= cutoff);
}

export function filterJobsByOrg(org: string | undefined, jobs: Job[]): Job[] {
	const key = normalizeOrgName(org);
	return key ? jobs.filter((job) => normalizeOrgName(job.org) === key) : jobs;
}

/** Home holds only the last 30 days of jobs, so choosing that range is the same as choosing none. */
export const HOME_DATE_RANGE: JobDateRange = "30d";

/** Returns `current` itself for a no-op change: a new object would re-rank the list and reset its page number. */
export function changeHomeFilters(current: JobFilterState, change: Partial<JobFilterState>): JobFilterState {
	const next = { ...current, ...change };
	if (next.dateRange === HOME_DATE_RANGE) next.dateRange = undefined;
	const keys = Object.keys(next) as Array<keyof JobFilterState>;
	return keys.every((key) => current[key] === next[key]) ? current : next;
}

export type ParsedStateParam =
	| { status: "none" }
	| { status: "valid"; code: string; name: string }
	| { status: "invalid"; raw: string };

/** Reads `?state=` for landing pages. Invalid or repeated parameters are preserved as errors rather than dropped. */
export function parseLandingStateParam(params: URLSearchParams): ParsedStateParam {
	const rawValues = params.getAll("state");
	if (rawValues.length === 0) return { status: "none" };
	if (rawValues.length > 1) return { status: "invalid", raw: rawValues.join(", ") };

	const raw = rawValues[0].trim();
	if (!raw) return { status: "invalid", raw: "" };

	const code = raw.toUpperCase();
	const name = stateNameForCode(code);
	return name ? { status: "valid", code, name } : { status: "invalid", raw };
}

export function jobMatchesField(department: Job["department"], field: string): boolean {
	const target = normalizeOrgName(field);
	if (!target) return false;
	return splitList(department).some((item) => normalizeOrgName(item) === target);
}

export function jobMatchesState(location: Job["location"], stateCode: string): boolean {
	const target = stateNameForCode(stateCode) ? stateCode.trim().toUpperCase() : null;
	if (!target) return false;
	return normalizeJobLocations(location).some((item) => parseStateCode(item) === target);
}

function matchesLocation(location: string, selected: string): boolean {
	const value = selected.slice(selected.indexOf(":") + 1);
	if (selected.startsWith("state:")) {
		const target = stateNameForCode(value) ? value.trim().toUpperCase() : null;
		return target !== null && parseStateCode(location) === target;
	}
	return location === value;
}

/**
 * Applies every filter except `skip`, which is how each dropdown counts its own options.
 * Returns `jobs` itself when nothing is set: HomeClient relies on that to keep the server's order.
 */
export function filterJobs(jobs: Job[], filters: JobFilterState, skip?: keyof JobFilterState, today?: string): Job[] {
	const { org, keyword, department, dateRange, locations }: Partial<JobFilterState> = {
		...filters,
		...(skip && { [skip]: undefined }),
	};

	let result = filterJobsByDateRange(dateRange, filterJobsByOrg(org, jobs), today);
	if (keyword) result = result.filter((job) => splitList(job.keywords).includes(keyword));
	if (department) result = result.filter((job) => jobMatchesField(job.department, department));
	if (locations?.length) {
		result = result.filter((job) =>
			normalizeJobLocations(job.location).some((location) =>
				locations.some((selected) => matchesLocation(location, selected))
			)
		);
	}
	return result;
}

export function searchJobs(jobs: Job[], search: string): Job[] {
	if (!search) return jobs;

	const query = search.toLowerCase();
	return jobs.filter((job) =>
		[
			job.job_title ?? "",
			job.org ?? "",
			...splitList(job.keywords),
			...normalizeJobLocations(job.location),
			...splitList(job.department),
		].some((text) => text.toLowerCase().includes(query))
	);
}
