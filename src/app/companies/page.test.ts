import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { Company } from "@/lib/companyTypes";
import { daysBefore, getToday } from "@/lib/today";
import CompaniesPage from "./page";

const db = vi.hoisted(() => ({ companies: [] as unknown[], orgs: [] as string[], error: null as string | null }));

vi.mock("@/lib/siteData", () => ({
	fetchCompanies: async () => ({ rows: db.companies, error: null }),
	fetchVisaJobCount: async () => ({ count: db.orgs.length, error: null }),
	fetchRecentLandingJobs: async () => ({ rows: db.orgs.map((org, age) => ({ org, department: null, location: null, job_posting_date: daysBefore(getToday(), age) })), error: db.error }),
}));

const company = (id: string, name: string, tags: string, exemptiondetails: string): Company => ({
	id, name, exemptiondetails, location: "New Haven, CT", h1b_approvals: 1, approvals_year: "FY2026", website: "", careers_url: "",
	linkedin_url: "", x_url: "", instagram_url: "", logo_url: "", tags, jobtitles: null, department: "Research", source: "",
});

beforeEach(() => {
	vi.setSystemTime("2026-12-28T20:00:00Z");
	db.companies = [
		company("1", "Yale", "Education, Research", "Yale is a university."),
		company("2", "Mayo Clinic", "Healthcare, Research", "Mayo runs a college."),
	];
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

it("names only universities in the universities answer", async () => {
	expect(renderToStaticMarkup(await CompaniesPage())).toContain("The universities on this list are Yale.");
});

it("dates the list by its newest job, or not at all without jobs", async () => {
	expect(renderToStaticMarkup(await CompaniesPage())).toContain("Updated Dec 28, 2026");
	db.orgs = [];
	expect(renderToStaticMarkup(await CompaniesPage())).not.toContain("Updated ");
});
