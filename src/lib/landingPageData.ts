import { cache } from "react";
import { notFound } from "next/navigation";
import { departmentStyle } from "./departmentColors";
import { getLandingPages, hiringEmployers, jobsForPage, type LandingPage } from "./landingPages";
import { fetchCompanies, fetchRecentVisaJobs } from "./siteData";

/** Cached so a page and its metadata share one read. */
export const loadLandingPage = cache(async (path: string) => {
	const [recent, companies] = await Promise.all([fetchRecentVisaJobs(), fetchCompanies()]);
	// Throwing keeps the last good page live; rendering would cache the error for a day.
	const error = recent.error ?? companies.error;
	if (error) throw new Error(`Refusing to cache an error page for /jobs/${path}: ${error}`);

	const pages = getLandingPages(recent.rows);
	const page = pages.find((candidate) => candidate.path === path);
	if (!page) notFound();

	const jobs = jobsForPage(recent.rows, page);
	return { page, pages, jobs, employers: hiringEmployers(jobs, companies.rows), companies: companies.rows };
});

export function landingColors({ kind, name }: LandingPage) {
	return kind === "field" ? departmentStyle(name) : { backgroundColor: "#ECECEF", color: "#0A0A0A" };
}
