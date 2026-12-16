import { describe, expect, it } from "vitest";
import { filterJobsByDateRange } from "./jobFilterUtils";
import { getThirtyDayCutoff, readAllRows } from "./siteData";

it.each([
	[new Date(2026, 7, 2, 23, 59), "2026-07-04"],
	[new Date(2026, 0, 15), "2025-12-17"],
	[new Date(2026, 2, 1), "2026-01-31"],
])("counts back 29 days from %s", (now, expected) => {
	expect(getThirtyDayCutoff(now)).toBe(expected);
});

it("matches the 'Last 30 days' filter, so the tab count and the filter agree", () => {
	const yesterday = new Date();
	yesterday.setDate(yesterday.getDate() - 1);
	const inside = { job_posting_date: getThirtyDayCutoff() };
	const outside = { job_posting_date: getThirtyDayCutoff(yesterday) };
	expect(filterJobsByDateRange("30d", [inside, outside])).toEqual([inside]);
});

describe("readAllRows", () => {
	const table = Array.from({ length: 2500 }, (_, index) => index);
	const read = (from: number, to: number) => Promise.resolve({ data: table.slice(from, to + 1), error: null });

	it("keeps reading past the 1000 rows Supabase returns at once", async () => {
		expect(await readAllRows(read)).toEqual({ rows: table, error: null });
	});

	it("reports a failure partway through instead of returning a short list", async () => {
		const failing = (from: number, to: number) =>
			from === 0 ? read(from, to) : Promise.resolve({ data: null, error: { message: "timeout" } });
		expect(await readAllRows(failing)).toEqual({ rows: [], error: "timeout" });
	});
});
