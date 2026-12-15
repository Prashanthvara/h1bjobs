import { expect, it } from "vitest";
import { filterJobsByDateRange } from "./jobFilterUtils";
import { getThirtyDayCutoff } from "./siteData";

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
