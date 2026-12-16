import type { MetadataRoute } from "next";
import { getLandingPages, isListed } from "@/lib/landingPages";
import { fetchRecentLandingJobs } from "@/lib/siteData";
import { getSiteUrl } from "@/lib/siteUrl";

const normalizedSiteUrl = getSiteUrl();

const dynamicLastModified = new Date();

// Update when the /about text changes.
const aboutLastModified = new Date(2026, 2, 13); // 2026-03-13

export const revalidate = 86400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	const { rows, error } = await fetchRecentLandingJobs();
	// Throwing keeps the last good sitemap, rather than telling search engines the landing pages are gone.
	if (error) throw new Error(`Refusing to cache a sitemap without landing pages: ${error}`);

	const landingPages = getLandingPages(rows).filter(isListed).map(({ path }) => ({
		url: `${normalizedSiteUrl}/jobs/${path}`,
		lastModified: new Date(),
		changeFrequency: "daily" as const,
		priority: 0.7,
	}));

	return [
		{
			url: normalizedSiteUrl,
			lastModified: dynamicLastModified,
			changeFrequency: "daily",
			priority: 1,
		},
		{
			url: `${normalizedSiteUrl}/companies`,
			lastModified: dynamicLastModified,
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
