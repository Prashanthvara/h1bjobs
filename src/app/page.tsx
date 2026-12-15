import type { Metadata } from "next";
import { HomeClient } from "@/components/HomeClient";
import { rankJobs } from "@/lib/jobRanking";
import { fetchCompanySummaries, fetchVisaJobCount, fetchVisaJobs } from "@/lib/siteData";

// A backstop: the scraper normally refreshes this page through POST /api/revalidate.
export const revalidate = 3600;

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
	const [jobs, companies, jobCount] = await Promise.all([
		fetchVisaJobs(),
		fetchCompanySummaries(),
		fetchVisaJobCount(),
	]);

	// Throwing keeps the last good page live; rendering would cache the error for an hour.
	if (jobs.error) throw new Error(`Refusing to cache an error page for the home route: ${jobs.error}`);
	if (jobCount.error) console.error("visa job count query failed:", jobCount.error);
	if (companies.error) console.error("company summary query failed:", companies.error);

	return (
		<HomeClient
			initialJobs={rankJobs(jobs.rows)}
			visaJobCount={jobCount.count}
			companies={companies.rows}
			companyCount={companies.error ? null : companies.rows.length}
		/>
	);
}
