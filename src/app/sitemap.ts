import type { MetadataRoute } from "next";
import { getLandingPages, isIndexable, jobsForPage } from "@/lib/landingPages";
import { fetchRecentLandingJobs } from "@/lib/siteData";
import { getSiteUrl } from "@/lib/siteUrl";

const normalizedSiteUrl = getSiteUrl();

const aboutLastModified = new Date(2026, 11, 29);

export const revalidate = 86400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	const { rows, error } = await fetchRecentLandingJobs();
	if (error) throw new Error(`Refusing to cache a sitemap without landing pages: ${error}`);

	const newestJobDate = (jobs: typeof rows) => jobs.map((job) => job.job_posting_date ?? "").sort().at(-1) || undefined;

	const landingPages = getLandingPages(rows).filter(isIndexable).map((page) => ({
		url: `${normalizedSiteUrl}/jobs/${page.path}`,
		lastModified: newestJobDate(jobsForPage(rows, page)),
		changeFrequency: "daily" as const,
		priority: 0.7,
	}));

	return [
		{
			url: normalizedSiteUrl,
			lastModified: newestJobDate(rows),
			changeFrequency: "daily",
			priority: 1,
		},
		{
			url: `${normalizedSiteUrl}/companies`,
			lastModified: newestJobDate(rows),
			changeFrequency: "weekly",
			priority: 0.8,
		},
		{
			url: `${normalizedSiteUrl}/about`,
			lastModified: aboutLastModified,
			changeFrequency: "monthly",
			priority: 0.5,
		},
		...landingPages,
	];
}
