import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { Company } from "@/lib/companyTypes";
import { getToday } from "@/lib/today";
import LandingRoute from "./page";

const yale: Company = {
	id: "1", name: "Yale", location: "New Haven, CT", h1b_approvals: 207, approvals_year: "2025", website: "", careers_url: "", linkedin_url: "",
	x_url: "", instagram_url: "", logo_url: "", exemptiondetails: null, tags: "", jobtitles: "Analyst", department: "Research", source: "",
};
const db = vi.hoisted(() => ({ companies: [] as unknown[] }));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), notFound: () => { throw new Error("404"); } }));
vi.mock("@/lib/siteData", () => {
	const job = (job_id: string, org: string) => ({
		job_id, org, job_title: "Analyst", location: ["New Haven, CT"], job_posting_date: getToday(), url: null, is_visa: true, keywords: null, department: ["Research"],
	});
	return {
		fetchRecentVisaJobs: async () => ({ rows: [job("1", "Yale"), job("2", "Duke")], error: null }),
		fetchCompanies: async () => ({ rows: db.companies, error: null }),
	};
});

const textOf = async (path: string) => {
	const markup = renderToStaticMarkup(await LandingRoute({ params: Promise.resolve({ slug: path.split("/") }) }));
	return markup.replaceAll(/<[^>]*>/g, "").replaceAll("&#x27;", "'");
};

beforeEach(() => { db.companies = [yale]; });

it("shows an employer's approvals and their year", async () => {
	const text = await textOf("at/yale");
	expect(text).toContain("H-1B approvals in 2025207");
	expect(text).toContain("Roles it has sponsoredAnalyst");
	expect(text).toContain("Yes, Yale sponsors H-1Bs. It had 207 approvals in 2025, and");
});

it("doesn't claim past approvals for an employer without any on record", async () => {
	const text = await textOf("at/duke");
	expect(text).toContain("Duke can sponsor your H-1B");
	expect(text).not.toContain("approval");
});

it("leaves out the year, and the empty list of roles, when they are missing", async () => {
	db.companies = [{ ...yale, approvals_year: null, jobtitles: null }];
	const text = await textOf("at/yale");
	expect(text).toMatch(/H-1B approvals ?207/);
	expect(text).not.toContain("null");
	expect(text).not.toContain("Roles it has sponsored");
});

it("adds up the approvals that are known", async () => {
	db.companies = [yale, { ...yale, name: "Duke", h1b_approvals: null, approvals_year: null }];
	const text = await textOf("research");
	expect(text).toContain("H-1B approvals between them207");
	expect(text).toContain("latest reported year, 2025, across all roles.");
	expect(text).not.toContain("null");
});
