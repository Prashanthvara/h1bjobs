import { describe, expect, it } from "vitest";
import { buildCompanyJobCounts } from "./companyJobCounts";

function daysAgo(days: number): string {
	const date = new Date();
	date.setDate(date.getDate() - days);
	return date.toLocaleDateString("en-CA");
}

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
		).toEqual({ c1: { org: "Stanford University", open: 4, recent: 2 } });
	});

	it("omits a company with nothing open", () => {
		expect(count(["Stanford University", daysAgo(45)], ["Yale University", daysAgo(1)])).toEqual({});
	});
});
