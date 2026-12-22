import type { Company } from "./companyTypes";
import { countedOptions, locationGroups, splitList } from "./facets";

export interface CompanyFilters {
	location?: string;
	role?: string;
	department?: string;
}

export function getCompanyLocationOptions(companies: Company[]) {
	return locationGroups(companies.map((company) => [company.location]));
}

/** Counts companies, so a value listed twice by one company counts once. */
export function getCompanyOptions(companies: Company[], field: "jobtitles" | "department") {
	return countedOptions(companies.flatMap((company) => [...new Set(splitList(company[field]))]));
}

function matchesLocation(location: string, selected: string): boolean {
	const [type, value] = selected.split(":");
	return type === "state" ? location.endsWith(value) : location === value;
}

/** Applies every filter except `skip`, which is how each dropdown counts its own options. */
export function filterCompanies(
	companies: Company[],
	filters: CompanyFilters,
	skip?: keyof CompanyFilters
): Company[] {
	const { location, role, department }: CompanyFilters = { ...filters, ...(skip && { [skip]: undefined }) };
	return companies.filter(
		(company) =>
			(!location || matchesLocation(company.location, location)) &&
			(!role || splitList(company.jobtitles).includes(role)) &&
			(!department || splitList(company.department).includes(department))
	);
}

export function searchCompanies(companies: Company[], search: string): Company[] {
	const query = search.toLowerCase();
	return companies.filter(({ name, jobtitles, department, tags }) =>
		[name, jobtitles, department, tags].some((text) => text?.toLowerCase().includes(query))
	);
}
