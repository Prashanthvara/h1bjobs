import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Hero } from "@/components/Hero";
import { ExploreTabs } from "@/components/ExploreTabs";
import { CompaniesClient } from "@/components/CompaniesClient";
import { buildCompanyJobCounts } from "@/lib/companyJobCounts";
import { routeMetadata } from "@/lib/sharedMetadata";
import { fetchCompanies, fetchVisaJobCount, fetchVisaJobOrgDates } from "@/lib/siteData";

// A backstop: the scraper normally refreshes this page through POST /api/revalidate.
export const revalidate = 3600;

export const metadata = routeMetadata({
	title: "H-1B Cap-Exempt Employers — Universities, Research Institutes & Nonprofits",
	socialTitle: "H-1B Cap-Exempt Employers",
	description:
		"Browse H-1B cap-exempt employers that can sponsor a visa without the lottery. See past approvals, the departments actively hiring, and why each organization qualifies as cap-exempt.",
	path: "/companies",
});

export default async function CompaniesPage() {
	const [companies, jobCount, orgDates] = await Promise.all([
		fetchCompanies(),
		fetchVisaJobCount(),
		fetchVisaJobOrgDates(),
	]);

	// Throwing keeps the last good page live; rendering would cache the error for an hour.
	if (companies.error) throw new Error(`Refusing to cache an error page for the companies route: ${companies.error}`);
	if (jobCount.error) console.error("visa job count query failed:", jobCount.error);
	if (orgDates.error) console.error("job org/date query failed:", orgDates.error);

	return (
		<div className="min-h-screen bg-white font-sans text-slate-900">
			<Header />
			<main className="flex flex-col items-center w-full">
				<Hero
					title="H-1B Cap-Exempt Employers"
					subtitle="Universities, research institutes, and non-profits that can sponsor your H-1B at any time of year — no cap, no lottery."
				>
					<ExploreTabs active="companies" jobCount={jobCount.count} companyCount={companies.rows.length} />
				</Hero>

				<CompaniesClient
					companies={companies.rows}
					jobCounts={buildCompanyJobCounts(companies.rows, orgDates.rows)}
				/>
			</main>
			<Footer />
		</div>
	);
}
