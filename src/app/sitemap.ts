import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/siteUrl";

const normalizedSiteUrl = getSiteUrl();

const dynamicLastModified = new Date();

// Update when the /about text changes.
const aboutLastModified = new Date(2026, 2, 13); // 2026-03-13

export const revalidate = 86400;

export default function sitemap(): MetadataRoute.Sitemap {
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
	];
}
