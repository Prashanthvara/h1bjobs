import { describe, expect, it } from "vitest";
import { DEFAULT_RANKING_WEIGHTS, hasActiveJobFilters, rankJobs, resolveRankingOptions, type RankableJob } from "./jobRanking";
import type { Job, JobFilterState } from "./jobTypes";

const job = (job_id: string, org: string, department: string, job_posting_date: string | null) =>
	({ job_id, org, department, job_posting_date }) as Job;
const ids = (jobs: Job[]) => jobs.map((j) => j.job_id);

// One employer's batch, then one job each from five others, all posted the same day.
const clustered = [
	...Array.from({ length: 11 }, (_, i) => job(`osu-${i}`, "Ohio State", i % 2 ? "Research" : "Clinical Care", "2026-08-17")),
	job("yale", "Yale", "Clinical Care", "2026-08-17"),
	job("duke", "Duke", "Engineering", "2026-08-17"),
	job("emory", "Emory", "Clinical Care", "2026-08-17"),
	job("penn", "Penn", "Research", "2026-08-17"),
	job("uf", "UF", "Research", "2026-08-17"),
];

describe("rankJobs", () => {
	it("spreads the top of the list across employers without losing or changing anything", () => {
		const before = ids(clustered);
		const ranked = rankJobs(clustered);
		expect(new Set(ranked.slice(0, 6).map((j) => j.org)).size).toBe(6);
		expect(ids(ranked).sort()).toEqual([...before].sort());
		expect(ids(clustered)).toEqual(before);
	});

	it("gives the same order whatever the input order, so server and browser agree", () => {
		const ranked = ids(rankJobs(clustered));
		expect(ids(rankJobs([...clustered].reverse()))).toEqual(ranked);
		expect(ids(rankJobs(rankJobs(clustered)))).toEqual(ranked);
	});

	it("gives the same order in every timezone, even across a clock change", () => {
		const jobs = [
			job("a-1", "A", "Research", "2026-03-12"),
			job("a-2", "A", "Research", "2026-03-12"),
			job("b-1", "B", "Research", "2026-03-06"),
		];
		const original = process.env.TZ;
		try {
			for (const zone of ["UTC", "America/New_York", "Australia/Lord_Howe"]) {
				process.env.TZ = zone;
				// The penalty sits just under the 6-day gap, so an hour's error would flip the order.
				expect(ids(rankJobs(jobs, { orgPenalty: 5.9999, deptPenalty: 0 }))).toEqual(["a-2", "a-1", "b-1"]);
			}
		} finally {
			process.env.TZ = original;
		}
	});

	it("still puts much newer jobs first, and undated jobs last", () => {
		const jobs = [
			job("undated", "C", "Research", null),
			job("stale", "B", "Research", "2026-07-17"),
			job("fresh-1", "A", "Research", "2026-08-17"),
			job("fresh-2", "A", "Research", "2026-08-17"),
		];
		expect(ids(rankJobs(jobs))).toEqual(["fresh-2", "fresh-1", "stale", "undated"]);
	});

	it("moves preferred jobs up", () => {
		const jobs = [job("new", "A", "Clinical Care", "2026-08-17"), job("liked", "B", "Research", "2026-08-16")];
		expect(ids(rankJobs(jobs))).toEqual(["new", "liked"]);
		expect(ids(rankJobs(jobs, { affinity: (j) => (j.department === "Research" ? 1 : 0) }))).toEqual(["liked", "new"]);
	});

	it("ranks 1000 jobs fast enough to run on every filter change", () => {
		const jobs = Array.from({ length: 1000 }, (_, i) =>
			job(`j${i}`, `Employer ${i % 18}`, `Department ${(i * 7) % 9}`, `2026-08-${String((i % 28) + 1).padStart(2, "0")}`)
		);
		rankJobs(jobs);
		const started = performance.now();
		rankJobs(jobs);
		expect(performance.now() - started).toBeLessThan(50);
	});

	it("returns the exact prefix of the full ranking when limit is set", () => {
		const full = ids(rankJobs(clustered));
		for (const k of [0, 1, 3, 8, clustered.length, clustered.length + 5]) {
			expect(ids(rankJobs(clustered, { limit: k }))).toEqual(full.slice(0, k));
		}
		expect(rankJobs(clustered, { limit: -2 })).toEqual([]);
		expect(rankJobs(clustered, { limit: Number.NaN })).toEqual([]);
		expect(ids(rankJobs(clustered, { limit: 3.9 }))).toEqual(full.slice(0, 3));
		expect(rankJobs([clustered[0]], { limit: 0 })).toEqual([]);
		expect(rankJobs([clustered[0]], { limit: 3 })).toEqual([clustered[0]]);
	});

	it("ranks minimal RankableJob records including array departments and omitted posting dates", () => {
		const subset: RankableJob[] = [
			{ job_id: "a", org: "Yale", department: ["Research", "Data"], job_posting_date: "2026-12-16" },
			{ job_id: "b", org: "Yale", department: ["Research"], job_posting_date: "2026-12-16" },
			{ job_id: "c", org: "Duke", department: "Engineering" },
			{ job_id: "d", org: "Penn", department: null, job_posting_date: "2026-12-16" },
		];
		const ranked = rankJobs(subset, { limit: 3 });
		expect(ranked.map((j) => j.job_id)).toEqual(["d", "b", "a"]);
		expect(rankJobs(subset).slice(0, 3).map((j) => j.job_id)).toEqual(["d", "b", "a"]);
	});
});

describe("filter-aware ranking", () => {
	const none: JobFilterState = { locations: [], search: "" };

	it("detects any active filter", () => {
		expect(hasActiveJobFilters(none)).toBe(false);
		const changes: Array<Partial<JobFilterState>> = [
			{ org: "Yale" }, { keyword: "R" }, { department: "Data" }, { dateRange: "7d" }, { locations: ["state:MI"] }, { search: "x" },
		];
		for (const change of changes) expect(hasActiveJobFilters({ ...none, ...change })).toBe(true);
	});

	it("stops spreading across a facet once it is filtered to one value", () => {
		const { orgPenalty, deptPenalty } = DEFAULT_RANKING_WEIGHTS;
		expect(resolveRankingOptions({ ...none, dateRange: "7d" })).toEqual({ orgPenalty, deptPenalty });
		expect(resolveRankingOptions({ ...none, org: "Yale" })).toEqual({ orgPenalty: 0, deptPenalty });
		expect(resolveRankingOptions({ ...none, department: "Data" })).toEqual({ orgPenalty, deptPenalty: 0 });
	});
});
