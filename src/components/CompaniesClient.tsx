"use client"

import { useMemo, useState } from "react";
import { Container } from "@/components/Container";
import { FilterBar } from "@/components/FilterBar";
import { CompanyList } from "@/components/CompanyList";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";
import { Combobox } from "@/components/ui/combobox";
import type { Company } from "@/lib/companyTypes";
import type { CompanyJobCounts } from "@/lib/companyJobCounts";
import { countLabel, TERMS } from "@/lib/copy";
import {
	filterCompanies,
	getCompanyLocationOptions,
	getCompanyOptions,
	searchCompanies,
	type CompanyFilters,
} from "@/lib/filterUtils";

interface CompaniesClientProps {
	companies: Company[];
	jobCounts: CompanyJobCounts;
	updated: string | null;
}

export function CompaniesClient({ companies, jobCounts, updated }: CompaniesClientProps) {
	const [filters, setFilters] = useState<CompanyFilters>({});
	const [searchQuery, setSearchQuery] = useState("");

	const { matches, locations, roles, departments } = useMemo(() => {
		const searched = searchCompanies(companies, searchQuery);
		return {
			matches: filterCompanies(searched, filters),
			locations: getCompanyLocationOptions(filterCompanies(searched, filters, "location")),
			roles: getCompanyOptions(filterCompanies(searched, filters, "role"), "jobtitles"),
			departments: getCompanyOptions(filterCompanies(searched, filters, "department"), "department"),
		};
	}, [companies, searchQuery, filters]);

	const bind = (key: keyof CompanyFilters) => ({
		selected: filters[key] ? [filters[key]] : [],
		onChange: ([value]: string[]) => setFilters({ ...filters, [key]: value }),
	});

	const hasActiveFilters = Boolean(searchQuery || filters.location || filters.role || filters.department);

	return (
		<>
			<Container className="pb-4">
				<FilterBar
					subject="employers"
					searchLabel="Search employers by name or role"
					searchPlaceholder="Name or role"
					searchQuery={searchQuery}
					onSearchChange={setSearchQuery}
					filters={
						<>
							<Combobox placeholder="Location" noun="location" groups={locations} {...bind("location")} />
							<Combobox placeholder="Roles" noun="role" options={roles} {...bind("role")} />
							<Combobox {...TERMS.field} options={departments} {...bind("department")} />
						</>
					}
					summary={countLabel(matches.length, "employer", "employers")}
					detail={!hasActiveFilters && updated && `Updated ${updated}`}
					onClear={
						hasActiveFilters
							? () => {
								setFilters({});
								setSearchQuery("");
							}
							: undefined
					}
				/>
			</Container>

			<Container className="pb-20">
				<div className="w-full flex flex-col gap-6">
					<h2 className="text-xl font-bold"><UnbrokenTerms>All cap-exempt employers</UnbrokenTerms></h2>
					<CompanyList companies={matches} jobCounts={jobCounts} />
				</div>
			</Container>
		</>
	);
}
