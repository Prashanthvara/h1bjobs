import type { Metadata } from "next";
import { BrowseJobs } from "@/components/BrowseJobs";
import { Container } from "@/components/Container";
import { LandingJobs } from "@/components/LandingJobs";
import { SponsorshipRecord, WhosHiring } from "@/components/LandingSidebar";
import { PageHeader } from "@/components/PageHeader";
import { SponsorshipFaq } from "@/components/SponsorshipFaq";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";
import { countLabel } from "@/lib/copy";
import { findLogo } from "@/lib/findLogo";
import { filterJobsByDateRange } from "@/lib/jobFilterUtils";
import { rankJobs, resolveRankingOptions } from "@/lib/jobRanking";
import {
	getLandingPages,
	isListed,
	MIN_INDEXED_JOBS,
	type LandingPage,
} from "@/lib/landingPages";
import { landingColors, loadLandingPage } from "@/lib/landingPageData";
import { normalizeOrgName } from "@/lib/orgName";
import { routeMetadata } from "@/lib/sharedMetadata";
import { fetchRecentLandingJobs } from "@/lib/siteData";
import { getToday } from "@/lib/today";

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
	const { page, employers } = await loadLandingPage((await params).slug.join("/"));
	const { heading, title, intro } = copyFor(page);
	const from = page.kind === "employer" ? "" : ` from ${countLabel(employers.length, "employer", "employers")}`;
	return {
		...routeMetadata({
			title,
			socialTitle: heading,
			description: `${countLabel(page.count, "recent opening", "recent openings")}${from}. ${intro}`,
			path: `/jobs/${page.path}`,
			preview: `jobs/${page.path}`,
		}),
		...(page.count < MIN_INDEXED_JOBS && { robots: { index: false, follow: true } }),
	};
}

export default async function LandingRoute({ params }: Props) {
	const { page, pages, jobs, employers, companies } = await loadLandingPage((await params).slug.join("/"));
	const { heading, intro } = copyFor(page);
	const { kind, name, path, count } = page;

	const { backgroundColor: tint, color: accent } = landingColors(page);
	const today = getToday();
	const addedThisWeek = filterJobsByDateRange("7d", jobs, today).length;
	const company = kind === "employer" ? employers[0]?.company : undefined;
	const approvals = employers.reduce((total, employer) => total + (employer.company?.h1b_approvals ?? 0), 0);

	const figures = [
		{ value: count, label: count === 1 ? "job" : "jobs", detail: "in the last 30 days" },
		...(kind === "employer" ? [] : [{ value: employers.length, label: employers.length === 1 ? "employer" : "employers", detail: "hiring" }]),
		...(approvals > 0 ? [{ value: approvals, label: "H-1B approvals", detail: company ? company.approvals_year && `in ${company.approvals_year}` : "between them" }] : []),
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
		<>
			<PageHeader title={heading} intro={intro} breadcrumb={name} logo={company?.logo_url} tint={tint}>
				<dl className="flex flex-wrap gap-x-8 gap-y-3 xl:gap-x-12">
					{figures.map(({ value, label, detail }) => (
						<div key={label} className="flex flex-col-reverse xl:flex-row-reverse xl:items-baseline xl:gap-2">
							<dt className="text-sm xl:text-base"><UnbrokenTerms>{label}</UnbrokenTerms>{detail && <span className="hidden xl:inline"> {detail}</span>}</dt>
							<dd className="text-2xl font-bold leading-7 tabular-nums">{value.toLocaleString("en-US")}</dd>
						</div>
					))}
				</dl>
			</PageHeader>

			<Container className="grid gap-12 pb-12 pt-4 xl:grid-cols-[minmax(0,1fr)_292px] xl:pb-22 xl:pt-8">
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
					today={today}
					addedThisWeek={addedThisWeek}
					accent={accent}
				/>
				{kind === "employer"
					? company && <SponsorshipRecord company={company} />
					: <WhosHiring employers={employers} jobLabel={kind === "field" ? `${name} jobs` : "Jobs"} accent={accent} />}
			</Container>

			<SponsorshipFaq />
			<BrowseJobs title="More cap-exempt jobs" pages={related} />
		</>
	);
}
