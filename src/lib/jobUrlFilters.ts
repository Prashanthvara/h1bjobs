import { isJobDateRange } from "@/lib/jobFilterUtils";
import type { JobFilterState } from "@/lib/jobTypes";

export type JobUrlFilterValues = Pick<JobFilterState, "org" | "dateRange">;

/** Reads `?org=` and `?range=`. An unusable value is dropped, leaving that filter off. */
export function parseJobUrlFilters(params: URLSearchParams): JobUrlFilterValues {
	const values: JobUrlFilterValues = {};

	const org = params.get("org")?.trim();
	if (org) values.org = org;

	const range = params.get("range")?.trim();
	if (range && isJobDateRange(range)) values.dateRange = range;

	return values;
}
