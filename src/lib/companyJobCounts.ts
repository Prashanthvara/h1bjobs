import type { Company } from "@/lib/companyTypes";
import type { OrgDateRow } from "@/lib/jobTypes";
import { countValues } from "@/lib/facets";
import { filterJobsByDateRange } from "@/lib/jobFilterUtils";
import { PREFIXES, slugForName } from "@/lib/landingPages";
import { normalizeOrgName, pickOrgRepresentatives } from "@/lib/orgName";

export interface CompanyJobCount {
	/** The spelling most jobs use. */
	org: string;
	/** The employer's page, after /jobs/, e.g. "at/yale-university". */
	path: string;
	/** Last 30 days. Never 0. */
	open: number;
	/** Last 7 days. */
	recent: number;
}

/** Keyed by company id. Companies with no open jobs are left out. */
export type CompanyJobCounts = Record<string, CompanyJobCount>;

export function buildCompanyJobCounts(
	companies: ReadonlyArray<Pick<Company, "id" | "name">>,
	rows: ReadonlyArray<OrgDateRow>
): CompanyJobCounts {
	const representatives = pickOrgRepresentatives(rows.map((r) => r.org));

	const openByOrg = countByOrg(filterJobsByDateRange("30d", [...rows]));
	const recentByOrg = countByOrg(filterJobsByDateRange("7d", [...rows]));

	const counts: CompanyJobCounts = {};
	for (const company of companies) {
		const key = normalizeOrgName(company.name);
		const open = openByOrg.get(key) ?? 0;
		if (open === 0) continue;

		counts[company.id] = {
			org: representatives.get(key) ?? company.name,
			path: PREFIXES.employer + slugForName(company.name),
			open,
			recent: recentByOrg.get(key) ?? 0,
		};
	}

	return counts;
}

function countByOrg(rows: OrgDateRow[]): Map<string, number> {
	return countValues(rows.map((row) => normalizeOrgName(row.org)).filter(Boolean));
}
