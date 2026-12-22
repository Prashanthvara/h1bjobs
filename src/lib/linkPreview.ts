import { countLabel, HOOK } from "./copy";
import type { Company } from "./companyTypes";
import type { LandingKind, LandingPage } from "./landingPages";
import { getToday } from "./today";

export const PREVIEW_SIZE = { width: 1200, height: 630 };

/** What a link preview picture shows. The page's title appears under it, so nothing here repeats that. */
export interface Preview {
	name?: string;
	/** "92 jobs." */
	count?: string;
	figure?: { value: string; label: string };
	/** Paths under /public. */
	logos: string[];
	background: string;
	dark?: boolean;
}

export const SITE_PREVIEWS = ["home", "employers", "about"] as const;
export type SitePreview = (typeof SITE_PREVIEWS)[number];

type PreviewCompany = Pick<Company, "logo_url" | "h1b_approvals" | "approvals_year">;

const MAX_LOGOS: Record<LandingKind, number> = { field: 6, state: 4, employer: 1 };
const MAX_SITE_LOGOS = 12;

function logosOf(companies: (Pick<Company, "logo_url"> | undefined)[], max: number): string[] {
	return companies.flatMap((company) => (company?.logo_url?.startsWith("/logos/") ? [company.logo_url] : [])).slice(0, max);
}

function figure(count: number, singular: string, plural: string) {
	return { value: count.toLocaleString("en-US"), label: count === 1 ? singular : plural };
}

export function landingPreview(
	{ kind, name, count }: LandingPage,
	employers: { company?: PreviewCompany }[],
	background: string
): Preview {
	const company = employers[0]?.company;
	const year = company?.approvals_year ? ` in ${company.approvals_year}` : "";
	return {
		name,
		count: `${countLabel(count, "job", "jobs")}.`,
		figure: kind !== "employer"
			? figure(employers.length, "employer", "employers")
			: company?.h1b_approvals
				? figure(company.h1b_approvals, `H-1B approval${year}`, `H-1B approvals${year}`)
				: undefined,
		logos: logosOf(employers.map((employer) => employer.company), MAX_LOGOS[kind]),
		background,
	};
}

export function sitePreview(page: SitePreview, jobCount: number, companies: Pick<Company, "logo_url">[]): Preview {
	const look = { logos: logosOf(companies, MAX_SITE_LOGOS), background: "#0A0A0A", dark: true };
	switch (page) {
		case "home":
			return { ...look, count: `${countLabel(jobCount, "job", "jobs")}.`, figure: figure(companies.length, "employer", "employers") };
		case "employers":
			return { ...look, count: `${countLabel(companies.length, "employer", "employers")}.`, figure: figure(jobCount, "job", "jobs") };
		case "about":
			return look;
	}
}

/**
 * Apps keep a picture for as long as its address stays the same, so the address carries the date.
 * Call this per request or render, never at module level: Workers have no clock there.
 */
export function previewImage(path: string, title: string, now?: Date) {
	return { url: `/og/${path}?v=${getToday(now)}`, ...PREVIEW_SIZE, alt: `${title}. ${HOOK}` };
}
