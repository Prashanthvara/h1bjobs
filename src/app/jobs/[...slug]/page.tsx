import { Fragment, cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrowseJobs } from "@/components/BrowseJobs";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { LandingJobs } from "@/components/LandingJobs";
import { SponsorshipRecord, WhosHiring } from "@/components/LandingSidebar";
import { SponsorshipFaq } from "@/components/SponsorshipFaq";
import { departmentStyle } from "@/lib/departmentColors";
import { findLogo } from "@/lib/findLogo";
import { filterJobsByDateRange } from "@/lib/jobFilterUtils";
import { rankJobs, resolveRankingOptions } from "@/lib/jobRanking";
import {
	getLandingPages,
	hiringEmployers,
	isListed,
	jobsForPage,
	MIN_INDEXED_JOBS,
	type LandingPage,
} from "@/lib/landingPages";
import { normalizeOrgName } from "@/lib/orgName";
import { routeMetadata } from "@/lib/sharedMetadata";
import { fetchCompanies, fetchRecentLandingJobs, fetchRecentVisaJobs } from "@/lib/siteData";

// Longer than the home page's hour because there are about 40 of these and each reads every recent job.
// The scraper refreshes them after it saves jobs, through POST /api/revalidate.
export const revalidate = 86400;

const RELATED_PER_KIND = 6;

type Props = { params: Promise<{ slug: string[] }> };

export async function generateStaticParams() {
	const { rows, error } = await fetchRecentLandingJobs();
	if (error) throw new Error(`Could not list landing pages: ${error}`);
	return getLandingPages(rows).filter(isListed).map(({ path }) => ({ slug: path.split("/") }));
}

/** Cached so the page and its metadata share one read. */
const loadPage = cache(async (path: string) => {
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

function copyFor({ kind, name }: LandingPage) {
	switch (kind) {
		case "field":
			return {
				heading: `Cap-exempt ${name.toLowerCase()} jobs`,
				title: `Cap-Exempt ${name} Jobs — H-1B Without the Lottery`,
				intro: "Universities, hospitals and institutes that can sponsor your H-1B at any time of year, with no lottery.",
			};
		case "state":
			return {
				heading: `Cap-exempt jobs in ${name}`,
				title: `Cap-Exempt Jobs in ${name} — H-1B Without the Lottery`,
				intro: `Universities, hospitals and institutes hiring in ${name} that can sponsor your H-1B at any time of year, with no lottery.`,
			};
		case "employer":
			return {
				heading: `Cap-exempt jobs at ${name}`,
				title: `${name} Jobs — Cap-Exempt H-1B Employer`,
				intro: `${name} can sponsor your H-1B at any time of year, with no lottery.`,
			};
	}
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { page, employers } = await loadPage((await params).slug.join("/"));
	const { heading, title, intro } = copyFor(page);
	const from = page.kind === "employer" ? "" : ` from ${employers.length} ${employers.length === 1 ? "employer" : "employers"}`;
	return {
		...routeMetadata({
			title,
			socialTitle: heading,
			description: `${page.count.toLocaleString("en-US")} recent openings${from}. ${intro}`,
			path: `/jobs/${page.path}`,
		}),
		...(page.count < MIN_INDEXED_JOBS && { robots: { index: false, follow: true } }),
	};
}

export default async function LandingRoute({ params }: Props) {
	const { page, pages, jobs, employers, companies } = await loadPage((await params).slug.join("/"));
	const { heading, intro } = copyFor(page);
	const { kind, name, path, count } = page;

	const { backgroundColor: tint, color: accent } =
		kind === "field" ? departmentStyle(name) : { backgroundColor: "#ECECEF", color: "#0A0A0A" };
	const addedThisWeek = filterJobsByDateRange("7d", jobs).length;
	const company = kind === "employer" ? employers[0]?.company : undefined;
	const approvals = employers.reduce((total, employer) => total + (employer.company?.h1b_approvals ?? 0), 0);

	const figures = [
		{ value: count, label: count === 1 ? "job" : "jobs", detail: "in the last 30 days" },
		...(kind === "employer" ? [] : [{ value: employers.length, label: employers.length === 1 ? "employer" : "employers", detail: "hiring" }]),
		...(approvals > 0 ? [{ value: approvals, label: "H-1B approvals", detail: company ? `in ${company.approvals_year}` : "between them" }] : []),
	];

	const jobOrgs = new Set(jobs.map((job) => normalizeOrgName(job.org)).filter(Boolean));
	const alertPages = pages.filter((candidate) =>
		candidate.kind === "field" ||
		candidate.kind === "state" ||
		candidate.path === path ||
		(candidate.kind === "employer" && jobOrgs.has(normalizeOrgName(candidate.name)))
	);

	const logos: Record<string, string> = {};
	for (const org of new Set(jobs.map((job) => job.org))) {
		const logo = findLogo(companies, org);
		if (org && logo) logos[org] = logo;
	}

	const related = (["field", "state", "employer"] as const).flatMap((relatedKind) =>
		pages.filter((other) => other.kind === relatedKind && other.path !== path && isListed(other)).slice(0, RELATED_PER_KIND)
	);

	return (
		<div className="min-h-screen bg-white font-sans text-[#0A0A0A]">
			<Header />
			<main>
				<div style={{ backgroundColor: tint }}>
					<div className="mx-auto max-w-7xl px-7 pb-6 pt-[18px] md:px-10 lg:px-[150px] xl:pb-9 xl:pt-7">
						<nav aria-label="Breadcrumb" className="flex gap-2 text-sm">
							<Link href="/" className="font-medium hover:underline" style={{ color: `color-mix(in srgb, ${accent} 85%, black)` }}>All jobs</Link>
							<span aria-hidden>/</span>
							<span aria-current="page">{name}</span>
						</nav>
						{company?.logo_url && (
							<div className="mt-6 flex size-[72px] items-center justify-center overflow-hidden rounded-xl bg-white">
								{/* eslint-disable-next-line @next/next/no-img-element -- a small local file */}
								<img src={company.logo_url} alt="" width={56} height={56} className="size-14 object-contain" />
							</div>
						)}
						<h1 className={`${company?.logo_url ? "mt-4" : "mt-[18px] xl:mt-9"} text-balance text-[42px] min-[375px]:text-5xl font-extrabold leading-none tracking-[-0.04em] xl:text-[76px] xl:leading-[78px]`}>
							{heading}
						</h1>
						<p className="mt-2.5 max-w-[640px] text-[17px] leading-[25px] xl:mt-3.5 xl:text-xl xl:leading-[30px]">
							{/* Keeps "H-1B" from splitting at its hyphen. */}
							{intro.split("H-1B").map((part, index) => (
								<Fragment key={index}>{index > 0 && <span className="whitespace-nowrap">H-1B</span>}{part}</Fragment>
							))}
						</p>
						<dl className="mt-[18px] flex flex-wrap gap-x-8 gap-y-3 xl:mt-9 xl:gap-x-12">
							{figures.map(({ value, label, detail }) => (
								<div key={label} className="flex flex-col-reverse xl:flex-row-reverse xl:items-baseline xl:gap-2">
									<dt className="text-sm xl:text-base">{label}<span className="hidden xl:inline"> {detail}</span></dt>
									<dd className="text-2xl font-bold leading-7 tabular-nums">{value.toLocaleString("en-US")}</dd>
								</div>
							))}
						</dl>
					</div>
				</div>

				<div className="mx-auto grid max-w-7xl gap-12 px-7 pb-12 pt-4 md:px-10 lg:px-[150px] xl:grid-cols-[minmax(0,1fr)_292px] xl:pb-[88px] xl:pt-8">
					<LandingJobs
						page={page}
						alertPages={alertPages}
						jobs={rankJobs(jobs, resolveRankingOptions({
							locations: [],
							search: "",
							org: kind === "employer" ? name : undefined,
							department: kind === "field" ? name : undefined,
						}))}
						logos={logos}
						addedThisWeek={addedThisWeek}
						accent={accent}
						tint={tint}
					/>
					{kind === "employer"
						? company && <SponsorshipRecord company={company} />
						: <WhosHiring employers={employers} jobLabel={kind === "field" ? `${name} jobs` : "Jobs"} accent={accent} />}
				</div>

				<SponsorshipFaq />
				<BrowseJobs title="More cap-exempt jobs" pages={related} />
			</main>
			<Footer />
		</div>
	);
}
