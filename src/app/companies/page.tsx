import { PageHeader } from "@/components/PageHeader";
import { ExploreTabs } from "@/components/ExploreTabs";
import { CompaniesClient } from "@/components/CompaniesClient";
import { buildCompanyJobCounts } from "@/lib/companyJobCounts";
import type { Company } from "@/lib/companyTypes";
import { routeMetadata } from "@/lib/sharedMetadata";
import { fetchCompanies, fetchRecentJobOrgDates, fetchVisaJobCount } from "@/lib/siteData";

export const revalidate = 3600;

export const generateMetadata = () => routeMetadata({
	title: "H-1B Cap-Exempt Employers — Universities, Research Institutes & Nonprofits",
	socialTitle: "H-1B Cap-Exempt Employers",
	description:
		"Browse H-1B cap-exempt employers that can sponsor a visa without the lottery. See past approvals, the fields actively hiring, and why each organization qualifies as cap-exempt.",
	path: "/companies",
	preview: "employers",
});

export default async function CompaniesPage() {
	const [companies, jobCount, orgDates] = await Promise.all([
		fetchCompanies(),
		fetchVisaJobCount(),
		fetchRecentJobOrgDates(),
	]);

	const error = companies.error ?? orgDates.error;
	if (error) throw new Error(`Refusing to cache an error page for the companies route: ${error}`);
	if (jobCount.error) console.error("visa job count query failed:", jobCount.error);

	const jobCounts = buildCompanyJobCounts(companies.rows, orgDates.rows);
	const openJobs = ({ id }: Company) => jobCounts[id]?.open ?? 0;

	return (
		<>
			<PageHeader
				title="H-1B Cap-Exempt Employers"
				intro="Universities, research institutes, and non-profits that can sponsor your H-1B at any time of year — no cap, no lottery."
			>
				<ExploreTabs active="companies" jobCount={jobCount.count} companyCount={companies.rows.length} />
			</PageHeader>
			<CompaniesClient
				companies={companies.rows.toSorted((a, b) => openJobs(b) - openJobs(a))}
				jobCounts={jobCounts}
			/>
		</>
	);
}
