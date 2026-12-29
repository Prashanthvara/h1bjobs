import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { Company } from "@/lib/companyTypes";
import { getToday } from "@/lib/today";
import CompaniesPage from "./page";

const db = vi.hoisted(() => ({ companies: [] as unknown[], orgs: [] as string[], error: null as string | null }));

vi.mock("@/lib/siteData", () => ({
	fetchCompanies: async () => ({ rows: db.companies, error: null }),
	fetchVisaJobCount: async () => ({ count: db.orgs.length, error: null }),
	fetchRecentLandingJobs: async () => ({ rows: db.orgs.map((org) => ({ org, department: null, location: null, job_posting_date: getToday() })), error: db.error }),
}));

const company = (id: string, name: string, exemptiondetails: string): Company => ({
	id, name, exemptiondetails, location: "New Haven, CT", h1b_approvals: 1, approvals_year: "FY2026", website: "", careers_url: "",
	linkedin_url: "", x_url: "", instagram_url: "", logo_url: "", tags: "", jobtitles: null, department: "Research", source: "",
});

beforeEach(() => {
	db.companies = [company("1", "Yale", "Yale is a university."), company("2", "Mayo Clinic", "Mayo runs a college.")];
	db.orgs = ["Yale", "Mayo Clinic", "Mayo Clinic"];
	db.error = null;
});

it("keeps the last good page when the job counts fail to load", async () => {
	db.error = "timeout";
	await expect(CompaniesPage()).rejects.toThrow("timeout");
});

it("puts each employer's exemption reason in the HTML, with the most open jobs first", async () => {
	const html = renderToStaticMarkup(await CompaniesPage());
	expect(html).toContain("Yale is a university.");
	expect(html.indexOf("Mayo runs a college.")).toBeGreaterThan(-1);
	expect(html.indexOf("Mayo runs a college.")).toBeLessThan(html.indexOf("Yale is a university."));
});
