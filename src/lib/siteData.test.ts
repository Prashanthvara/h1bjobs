import { afterEach, describe, expect, it, vi } from "vitest";
import { buildCompanyJobCounts } from "./companyJobCounts";
import { filterJobsByDateRange } from "./jobFilterUtils";
import { fetchRecentJobOrgDates, getThirtyDayCutoff, readAllRows } from "./siteData";
import { daysBefore, getToday } from "./today";

it("matches the 'Last 30 days' filter, so the tab count and the filter agree", () => {
	const inside = { job_posting_date: getThirtyDayCutoff() };
	const outside = { job_posting_date: daysBefore(getToday(), 30) };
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

describe("fetchRecentJobOrgDates", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
	});

	it("counts past 1,000 rows", async () => {
		vi.stubEnv("SUPABASE_URL", "https://db.example.com");
		vi.stubEnv("SUPABASE_ANON_KEY", "anon");
		const table = Array.from({ length: 1001 }, () => ({ org: "Stanford University", job_posting_date: getToday() }));
		vi.stubGlobal("fetch", async (input: string | URL | Request) => {
			const params = new URL(input instanceof Request ? input.url : input).searchParams;
			const from = Number(params.get("offset") ?? 0);
			// Like Supabase, never more than 1000 rows at once.
			return Response.json(table.slice(from, from + Math.min(Number(params.get("limit") ?? 1000), 1000)));
		});

		const { rows, error } = await fetchRecentJobOrgDates();

		expect(error).toBeNull();
		expect(buildCompanyJobCounts([{ id: "c1", name: "Stanford University" }], rows).c1.open).toBe(1001);
	});
});
