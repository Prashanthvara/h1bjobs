import { describe, expect, it } from "vitest";
import { buildCompanyJobCounts } from "./companyJobCounts";
import { getLandingPages } from "./landingPages";
import { daysBefore, getToday } from "./today";

const daysAgo = (days: number) => daysBefore(getToday(), days);

const count = (...rows: Array<[string | null, string | null]>) =>
	buildCompanyJobCounts(
		[{ id: "c1", name: "The Stanford University" }],
		rows.map(([org, job_posting_date]) => ({ org, job_posting_date }))
	);

describe("buildCompanyJobCounts", () => {
	it("counts 30 days as open and 7 days as recent, across spellings", () => {
		expect(
			count(
				["Stanford University", daysAgo(0)],
				["Stanford University", daysAgo(6)],
				["stanford university", daysAgo(7)],
				["Stanford University", daysAgo(29)],
				["Stanford University", daysAgo(30)],
				["Stanford University", null],
				[null, daysAgo(1)]
			)
		).toEqual({ c1: { org: "Stanford University", path: "at/stanford-university", open: 4, recent: 2 } });
	});

	it("omits a company with nothing open", () => {
		expect(count(["Stanford University", daysAgo(45)], ["Yale University", daysAgo(1)])).toEqual({});
	});

	it("links to the employer page", () => {
		// The company table says "The Stanford University"; the page address drops "The".
		expect(count(["Stanford University", daysAgo(1)]).c1.path).toBe("at/stanford-university");
	});

	it("agrees with the employer's page", () => {
		const orgs = ["Stanford University", "The Stanford University", "STANFORD UNIVERSITY", "Stanford Health Care"];
		const rows = orgs.map((org) => ({ org, job_posting_date: daysAgo(2), department: null, location: null }));
		const { path, open } = buildCompanyJobCounts([{ id: "c1", name: "Stanford University" }], rows).c1;

		expect(open).toBe(getLandingPages(rows).find((page) => page.path === path)?.count);
		expect(open).toBe(3);
	});
});
