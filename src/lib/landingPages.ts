import type { Company } from "./companyTypes";
import { countValues, splitList, STATE_NAMES } from "./facets";
import { normalizeJobLocations } from "./jobFilterUtils";
import type { Job } from "./jobTypes";
import { normalizeOrgName, pickOrgRepresentatives } from "./orgName";

export type LandingKind = "field" | "state" | "employer";

export interface LandingPage {
	kind: LandingKind;
	name: string;
	/** Everything after /jobs/, e.g. "research", "in/ohio", "at/yale-university". */
	path: string;
	count: number;
}

export type LandingJob = Pick<Job, "org" | "department" | "location">;

/** Pages with fewer jobs still work, but aren't linked or in the sitemap: near-empty pages hurt the whole site's ranking. */
export const MIN_LISTED_JOBS = 25;
/** Below this, search engines are asked not to index the page. */
export const MIN_INDEXED_JOBS = 10;

export const PREFIXES: Record<LandingKind, string> = { field: "", state: "in/", employer: "at/" };

/** Facilities jobs rarely meet the H-1B degree requirement, and "Other" means nothing to a visitor. */
const EXCLUDED_FIELDS = new Set(["facilities", "other"]);

function stateNames(job: LandingJob): string[] {
	return normalizeJobLocations(job.location).flatMap((location) => {
		const code = location.match(/(?:,| -) ([A-Z]{2})$/)?.[1];
		return code && STATE_NAMES[code] ? [STATE_NAMES[code]] : [];
	});
}

function namesFor(kind: LandingKind, job: LandingJob): string[] {
	if (kind === "state") return stateNames(job);
	if (kind === "employer") return job.org ? [job.org] : [];
	return splitList(job.department).filter((field) => !EXCLUDED_FIELDS.has(field.toLowerCase()));
}

/** normalizeOrgName gives spellings that should share a page the same address. */
const pathFor = (kind: LandingKind, name: string) => PREFIXES[kind] + normalizeOrgName(name).replaceAll(" ", "-");

const pathsFor = (kind: LandingKind, job: LandingJob) => [...new Set(namesFor(kind, job).map((name) => pathFor(kind, name)))];

/** Every possible page, fields first, then states, then employers, each with the most jobs first. */
export function getLandingPages(jobs: LandingJob[]): LandingPage[] {
	return (Object.keys(PREFIXES) as LandingKind[]).flatMap((kind) => {
		const counts = countValues(jobs.flatMap((job) => pathsFor(kind, job)));
		return [...pickOrgRepresentatives(jobs.flatMap((job) => namesFor(kind, job))).values()]
			.map((name) => {
				const path = pathFor(kind, name);
				return { kind, name, path, count: counts.get(path) ?? 0 };
			})
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
	});
}

export const isListed = (page: LandingPage) => page.count >= MIN_LISTED_JOBS;

export function jobMatchesPage(kind: LandingKind, path: string, job: LandingJob): boolean {
	return pathsFor(kind, job).includes(path);
}

export function jobsForPage<T extends LandingJob>(jobs: T[], page: LandingPage): T[] {
	return jobs.filter((job) => pathsFor(page.kind, job).includes(page.path));
}

export interface HiringEmployer {
	name: string;
	path: string;
	count: number;
	/** Undefined when the employer isn't in the company table. */
	company?: Company;
}

export function hiringEmployers(jobs: LandingJob[], companies: Company[]): HiringEmployer[] {
	const byName = new Map(companies.map((company) => [normalizeOrgName(company.name), company]));
	return getLandingPages(jobs)
		.filter((page) => page.kind === "employer")
		.map(({ name, path, count }) => ({ name, path, count, company: byName.get(normalizeOrgName(name)) }));
}
