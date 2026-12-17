import { labelFor } from "@/lib/alerts/target";
import type { AlertTarget } from "@/lib/alerts/types";
import { STATE_NAMES } from "@/lib/facets";
import type { JobFilterState } from "@/lib/jobTypes";
import { PREFIXES, type LandingPage } from "@/lib/landingPages";
import { normalizeOrgName } from "@/lib/orgName";

type HomeFilters = Partial<Omit<JobFilterState, "department" | "org">> & {
	department?: string | string[];
	org?: string | string[];
};

const all: AlertTarget = { kind: "all", value: "", label: labelFor("all", "") };

export function pageAlertTarget({ kind, name, path }: LandingPage): AlertTarget {
	return { kind, value: path.slice(PREFIXES[kind].length), label: labelFor(kind, name) };
}

function values(filter?: string | string[]) {
	return Array.isArray(filter) ? filter : filter ? [filter] : [];
}

export function homeAlertTarget(filters: HomeFilters, pages: LandingPage[]): AlertTarget {
	if (filters.search || filters.keyword || filters.dateRange) return all;

	const departments = values(filters.department);
	const orgs = values(filters.org);
	const locations = filters.locations ?? [];
	if (departments.length + orgs.length + locations.length !== 1) return all;

	const kind = departments.length ? "field" : orgs.length ? "employer" : "state";
	const stateCode = locations[0]?.match(/^state:([A-Z]{2})$/)?.[1];
	const name = departments[0] ?? orgs[0] ?? (stateCode && STATE_NAMES[stateCode]);
	if (!name) return all;

	const key = normalizeOrgName(name);
	const page = pages.find((page) => page.kind === kind && normalizeOrgName(page.name) === key);
	return page ? pageAlertTarget(page) : all;
}
