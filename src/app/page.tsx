import type { Metadata } from "next";
import { BrowseJobs } from "@/components/BrowseJobs";
import { HomeClient } from "@/components/HomeClient";
import { rankJobs } from "@/lib/jobRanking";
import { getLandingPages, isListed } from "@/lib/landingPages";
import { fetchCompanySummaries, fetchRecentLandingJobs, fetchVisaJobCount, fetchVisaJobs } from "@/lib/siteData";
import { getToday } from "@/lib/today";

// A backstop: the scraper normally refreshes this page through POST /api/revalidate.
export const revalidate = 3600;

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
	const [jobs, companies, jobCount, landingJobs] = await Promise.all([
		fetchVisaJobs(),
		fetchCompanySummaries(),
		fetchVisaJobCount(),
		fetchRecentLandingJobs(),
	]);

	// Throwing keeps the last good page live; rendering would cache the error for an hour.
	if (jobs.error) throw new Error(`Refusing to cache an error page for the home route: ${jobs.error}`);
	if (jobCount.error) console.error("visa job count query failed:", jobCount.error);
	if (companies.error) console.error("company summary query failed:", companies.error);

	if (landingJobs.error) console.error("landing page query failed:", landingJobs.error);

	const landingPages = getLandingPages(landingJobs.rows).filter(isListed);

	return (
		<HomeClient
			today={getToday()}
			initialJobs={rankJobs(jobs.rows)}
			visaJobCount={jobCount.count}
			companies={companies.rows}
			companyCount={companies.error ? null : companies.rows.length}
			browse={landingPages.length > 0 && <BrowseJobs title="Browse cap-exempt jobs" pages={landingPages} />}
		/>
	);
}
