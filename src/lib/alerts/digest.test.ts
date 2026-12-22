import { expect, test } from "vitest";
import {
	actionableUrl,
	createDigestBuilder,
	microseconds,
	preheaderFor,
	subjectFor,
} from "@/lib/alerts/digest";
import type { DigestJob, SubscriberAlert } from "@/lib/alerts/types";
import { rankJobs } from "@/lib/jobRanking";

const site = "https://example.org";
const last_cutoff_at = "2026-12-14T11:00:00Z";
const allJobs: SubscriberAlert = { kind: "all", value: "", label: "jobs", last_cutoff_at };
const research: SubscriberAlert = { kind: "field", value: "research", label: "research jobs", last_cutoff_at };
const ohio: SubscriberAlert = { kind: "state", value: "ohio", label: "jobs in Ohio", last_cutoff_at };
const jhu: SubscriberAlert = { kind: "employer", value: "jhu", label: "jobs at JHU", last_cutoff_at };

const buildDigest = (alerts: SubscriberAlert[], jobs: DigestJob[], siteUrl: string) => createDigestBuilder(jobs, siteUrl).build(alerts);

type TestJob = DigestJob & { job_posting_date?: string | null };

function job(job_id: string, fields: Partial<TestJob> = {}): TestJob {
	return {
		job_id,
		job_title: "Research Data Analyst",
		org: "Johns Hopkins University",
		department: "Research",
		location: null,
		url: `https://example.org/jobs/${encodeURIComponent(job_id)}`,
		job_posting_date: "2026-12-15",
		first_seen_at: "2026-12-15T11:00:00Z",
		...fields,
	};
}

function seededShuffle<T>(items: T[], seed = 42): T[] {
	const copy = items.slice();
	let state = seed;
	for (let i = copy.length - 1; i > 0; i--) {
		state = (state * 1664525 + 1013904223) >>> 0;
		const j = state % (i + 1);
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}


test("dedupes across alerts and prioritizes more specific alerts regardless of order", () => {
	const shared = job("1", { org: "JHU", department: "Research" });
	const jhuOnly = job("2", { org: "JHU", department: "Finance" });
	const ohioOnly = job("3", { org: "OSU", department: "Finance", location: ["Columbus, OH"] });
	const residual = job("4", { org: "Duke", department: "Finance", location: ["Durham, NC"] });

	const expected = {
		total: 4,
		shown: 4,
		sections: [
			{ label: jhu.label, pageUrl: site + "/jobs/at/jhu", total: 2, jobs: [jhuOnly, shared] },
			{ label: ohio.label, pageUrl: site + "/jobs/in/ohio", total: 1, jobs: [ohioOnly] },
			{ label: "Other new jobs", pageUrl: site + "/", total: 1, jobs: [residual] },
		],
	};

	expect(buildDigest([allJobs, ohio, research, jhu], [shared, jhuOnly, ohioOnly, residual], site)).toEqual(expected);
	expect(buildDigest([jhu, research, ohio, allJobs], seededShuffle([shared, jhuOnly, ohioOnly, residual]), site)).toEqual(expected);
});

test("field_state takes highest priority ahead of employer, field, state, and all", () => {
	const floridaResearch = {
		kind: "field_state",
		value: "research/florida",
		label: "research jobs in Florida",
		last_cutoff_at,
	} satisfies SubscriberAlert;

	const ufResearch = job("1", { org: "UF", department: "Research", location: ["Gainesville, FL"] });
	const ufFinance = job("2", { org: "UF", department: "Finance", location: ["Gainesville, FL"] });
	const uf = { kind: "employer" as const, value: "uf", label: "jobs at UF", last_cutoff_at };
	const fl = { kind: "state" as const, value: "florida", label: "jobs in Florida", last_cutoff_at };

	const digest = buildDigest([allJobs, fl, research, uf, floridaResearch], [ufFinance, ufResearch], site);
	expect(digest.sections.map((s) => [s.label, s.pageUrl, s.jobs.map((j) => j.job_id)])).toEqual([
		["research jobs in Florida", `${site}/jobs/research?state=FL`, ["1"]],
		["jobs at UF", `${site}/jobs/at/uf`, ["2"]],
	]);
});

test("keeps original all-jobs label when it is the only nonempty section", () => {
	const single = buildDigest([ohio, allJobs], [job("1", { org: "Duke", department: "Finance" })], site);
	expect(single.sections).toHaveLength(1);
	expect(single.sections[0].label).toBe("jobs");
});

test("deduplicates duplicate alerts keeping the earliest cutoff", () => {
	const newer = { ...research, last_cutoff_at: "2026-12-16T11:00:00Z" };
	const older = { ...research, last_cutoff_at: "2026-12-13T11:00:00Z" };
	const earlyJob = job("early", { first_seen_at: "2026-12-14T11:00:00Z" });
	const digest = buildDigest([newer, older], [earlyJob], site);
	expect(digest.total).toBe(1);
	expect(digest.shown).toBe(1);
	expect(digest.sections[0].jobs).toEqual([earlyJob]);
});

test("caps at 8 for one alert and 10 for two, round-robin", () => {
	const jobs = Array.from({ length: 20 }, (_, i) => job(`r${i}`, { org: `Org ${i}` }));
	const local = Array.from({ length: 20 }, (_, i) => job(`o${i}`, { org: `Ohio ${i}`, department: null, location: ["Dover, OH"] }));
	const single = buildDigest([research], jobs, site);
	expect(single).toMatchObject({ total: 20, shown: 8 });
	expect(single.sections[0].jobs).toHaveLength(8);

	const both = buildDigest([research, ohio], [...jobs, ...local], site);
	expect(both).toMatchObject({ total: 40, shown: 10 });
	expect(both.sections.map((s) => [s.total, s.jobs.length])).toEqual([[20, 5], [20, 5]]);
	const uneven = buildDigest([research, ohio], [...jobs, local[0]], site);
	expect(uneven.sections.map((s) => s.jobs.length)).toEqual([9, 1]);
	const employer = Array.from({ length: 8 }, (_, i) => job(`j${i}`, { org: "JHU", department: null }));
	const three = buildDigest([research, ohio, jhu], [...jobs, ...local, ...employer], site);
	expect(three.sections.map((s) => s.label)).toEqual([jhu.label, research.label, ohio.label]);
	expect(three.sections.map((s) => s.jobs.length)).toEqual([4, 3, 3]);
	expect(buildDigest([research, ohio], jobs, site).shown).toBe(10);
});

test("only jobs newer than each alert's cutoff, assigning overlaps to more specific alert when eligible", () => {
	const early = { ...jhu, last_cutoff_at: "2026-12-13T11:00:00Z" };
	const lateSpecific = { ...jhu, last_cutoff_at: "2026-12-15T12:00:00Z" };
	const boundary = job("1", { org: "JHU", first_seen_at: "2026-12-14T06:00:00-05:00" });
	const old = job("2", { org: "JHU", first_seen_at: early.last_cutoff_at });
	const recent = job("3", { org: "JHU", first_seen_at: "2026-12-15T11:00:00Z" });

	const digest = buildDigest([research, early], [boundary, old, recent], site);
	expect(digest.sections.map((s) => [s.label, s.jobs.map((j) => j.job_id)])).toEqual([
		[jhu.label, ["3", "1"]],
	]);

	// When the specific alert's cutoff excludes a job, the broader eligible alert still gets it.
	const fallback = buildDigest([research, lateSpecific], [recent], site);
	expect(fallback.sections.map((s) => [s.label, s.jobs.map((j) => j.job_id)])).toEqual([
		[research.label, ["3"]],
	]);
});

test("ranks with posting date freshness, employer variety, and matches full rankJobs prefix", () => {
	// Modeled on the December replay: 1 UF batch of 15 + 7 other employers, same posting date.
	const ufBatch = Array.from({ length: 15 }, (_, i) =>
		job(`uf-${String(i).padStart(2, "0")}`, { org: "University of Florida", job_posting_date: "2026-12-16" })
	);
	const others = ["Yale", "Duke", "Emory", "Penn", "Cornell", "Columbia", "Stanford"].map((org, i) =>
		job(`other-${i}`, { org, department: i % 2 ? "Engineering" : "Clinical Care", job_posting_date: "2026-12-16" })
	);
	const pool = [...ufBatch, ...others];

	const digest = buildDigest([allJobs], pool, site);
	expect(digest.shown).toBe(8);
	expect(new Set(digest.sections[0].jobs.map((j) => j.org)).size).toBeGreaterThanOrEqual(6);
	expect(digest.sections[0].jobs.map((j) => j.job_id)).toEqual(rankJobs(pool).slice(0, 8).map((j) => j.job_id));

	// Shuffled input produces identical selection.
	expect(buildDigest([allJobs], seededShuffle(pool, 99), site).sections[0].jobs.map((j) => j.job_id))
		.toEqual(digest.sections[0].jobs.map((j) => j.job_id));

	// Single employer still fills all 8 slots.
	const oneEmployer = buildDigest([allJobs], ufBatch, site);
	expect(oneEmployer).toMatchObject({ total: 15, shown: 8 });
});

test("employer alert orders by posting date without org penalty and field alert drops dept penalty", () => {
	const jhuJobs = [
		job("newer", { org: "JHU", department: "Research", job_posting_date: "2026-12-16" }),
		job("same-day", { org: "JHU", department: "Research", job_posting_date: "2026-12-15" }),
		job("older", { org: "JHU", department: "Finance", job_posting_date: "2026-12-14" }),
	];
	expect(buildDigest([jhu], jhuJobs, site).sections[0].jobs.map((j) => j.job_id)).toEqual([
		"newer",
		"same-day",
		"older",
	]);

	const researchJobs = [
		job("a-1", { org: "Yale", department: "Research, Data", job_posting_date: "2026-12-16" }),
		job("b-1", { org: "Duke", department: "Research, Data", job_posting_date: "2026-12-16" }),
		job("c-1", { org: "Penn", department: "Research, Data", job_posting_date: "2026-12-15" }),
	];
	expect(buildDigest([research], researchJobs, site).sections[0].jobs.map((j) => j.job_id)).toEqual(
		rankJobs(researchJobs, { deptPenalty: 0 }).map((j) => j.job_id)
	);
});

test("preserves Postgres microseconds at the cutoff and handles space/+00 timestamps", () => {
	const alert = { ...research, last_cutoff_at: "2026-12-14T11:00:00.123456Z" };
	const jobs = [
		job("c", { first_seen_at: alert.last_cutoff_at }),
		job("b", { first_seen_at: "2026-12-14T11:00:00.123457+00:00" }),
		job("a", { first_seen_at: "2026-12-14 11:00:00.12346+00" }),
	];
	const digest = buildDigest([alert], jobs, site);
	expect(digest.sections.flatMap((s) => s.jobs.map((j) => j.job_id)).sort()).toEqual(["a", "b"]);
	expect(microseconds("2026-12-14T11:00:00.123457+00:00")).toBeGreaterThan(microseconds(alert.last_cutoff_at));
	expect(Number.isNaN(microseconds("not-a-timestamp"))).toBe(true);
});

test("filters unactionable URLs, placeholder titles, invalid timestamps, and counts exclusions", () => {
	const valid = job("ok");
	const report = createDigestBuilder([
		valid,
		job("rel", { url: "/relative/path" }),
		job("js", { url: "javascript:alert(1)" }),
		job("ftp", { url: "ftp://example.org/job" }),
		job("empty-url", { url: null }),
		job("bad-url", { url: "https://" }),
		job("blank-title", { job_title: "   " }),
		job("placeholder-title", { job_title: "N/A" }),
		job("punct-title", { job_title: "---" }),
		job("bad-time", { first_seen_at: "invalid" }),
	], site);

	const digest = report.build([research]);
	expect(digest).toMatchObject({ total: 1, shown: 1 });
	expect(digest.sections[0].jobs).toEqual([valid]);
	expect(report.excluded).toEqual({
		invalid_timestamp: 1,
		invalid_url: 5,
		missing_title: 3,
		duplicate_id: 0,
		duplicate_posting: 0,
	});
	expect(actionableUrl("https://example.org/apply?a=1&b=2")).toBe("https://example.org/apply?a=1&b=2");
	expect(actionableUrl("java\tscript:alert(1)")).toBe("");
});

test("deduplicates duplicate job_ids and identical postings while keeping distinct roles on a shared careers URL", () => {
	const olderCopy = job("dup", { first_seen_at: "2026-12-15T10:00:00Z", job_title: "Analyst" });
	const newerCopy = job("dup", { first_seen_at: "2026-12-15T12:00:00Z", job_title: "Analyst" });
	const sharedUrl = "https://example.org/careers";
	const repostA = job("p1", { org: "Yale", job_title: "Data Scientist", url: sharedUrl, first_seen_at: "2026-12-15T09:00:00Z" });
	const repostB = job("p2", { org: "The Yale", job_title: "Data Scientist", url: sharedUrl + "#apply", first_seen_at: "2026-12-15T11:00:00Z" });
	const distinctRole = job("p3", { org: "Yale", job_title: "Lab Manager", url: sharedUrl, first_seen_at: "2026-12-15T11:00:00Z" });

	const report = createDigestBuilder([olderCopy, newerCopy, repostA, repostB, distinctRole], site);
	const d1 = report.build([research]);
	const d2 = buildDigest([research], [distinctRole, repostB, newerCopy, olderCopy, repostA], site);

	expect(report.excluded).toMatchObject({ duplicate_id: 1, duplicate_posting: 1 });
	expect(d1.total).toBe(3);
	expect(d1.sections[0].jobs.map((j) => j.job_id)).toEqual(d2.sections[0].jobs.map((j) => j.job_id));
	expect(d1.sections[0].jobs.map((j) => j.job_id)).toContain("p2");
	expect(d1.sections[0].jobs.map((j) => j.job_id)).toContain("p3");
});

test("no matching jobs gives total 0 and no sections", () => {
	expect(buildDigest([ohio], [job("1")], site)).toEqual({ total: 0, shown: 0, sections: [] });
	expect(subjectFor({ total: 0, shown: 0, sections: [] })).toBe("");
	expect(preheaderFor({ total: 0, shown: 0, sections: [] })).toBe("");
});

const digestOf = (jobs: DigestJob[], total = jobs.length, label = "research jobs") =>
	({ total, shown: jobs.length, sections: [{ label, pageUrl: site, total, jobs }] });

test("subject leads with an employer and job, and counts the rest", () => {
	const lead = job("1", { org: "Duke University", job_title: "Data Analyst" });
	expect(subjectFor(digestOf([lead]))).toBe("Duke University is hiring: Data Analyst");
	expect(subjectFor(digestOf([lead], 88))).toBe("Duke University is hiring: Data Analyst + 87 more");
});

test("subject uses the first listed job that fits in 80 characters", () => {
	const long = job("1", { org: "Yale University", job_title: "Very long title ".repeat(6) });
	const unnamed = job("2", { org: null, job_title: "Analyst" });
	const fits = job("3", { org: "Duke University", job_title: "Data Analyst" });
	expect(subjectFor(digestOf([long, unnamed, fits], 9))).toBe("Duke University is hiring: Data Analyst + 8 more");
	const at = (length: number) => subjectFor(digestOf([job("1", { org: "UF", job_title: "x".repeat(length - "UF is hiring: ".length) })]));
	expect(at(80)).toHaveLength(80);
	expect(at(81)).toBe("1 new research job");
});

test("subject falls back to a count that reads naturally and stays short", () => {
	const unnamed = [job("1", { org: null })];
	expect(subjectFor(digestOf(unnamed, 1))).toBe("1 new research job");
	expect(subjectFor(digestOf(unnamed, 9, "research jobs in Florida"))).toBe("9 new research jobs in Florida");
	expect(subjectFor(digestOf(unnamed, 12, "jobs"))).toBe("12 new jobs");
	const shortened = subjectFor(digestOf(unnamed, 12, `jobs at ${"Very Long University Name ".repeat(5)}`));
	expect(shortened.length).toBeLessThanOrEqual(80);
	expect(shortened.endsWith("…")).toBe(true);
});

test("control characters in scraped text never reach the subject", () => {
	const subject = subjectFor(digestOf([job("1", { org: "Duke\r\nBcc: x", job_title: "Data\u0000 Analyst\u0007" })]));
	expect(subject).toBe("Duke Bcc: x is hiring: Data Analyst");
});

test("preview names employers the subject does not", () => {
	const at = (id: string, org: string | null) => job(id, { org, job_title: "Analyst" });
	const duke = at("1", "Duke");
	expect(preheaderFor(digestOf([duke, at("2", "The Duke"), at("3", "Yale"), at("4", "UF"), at("5", "MIT")]))).toBe("Also new: Yale, UF and more.");
	expect(preheaderFor(digestOf([duke, at("2", "Yale"), at("3", "UF")]))).toBe("Also new: Yale and UF.");
	expect(preheaderFor(digestOf([duke, at("2", "Yale")]))).toBe("Also new: Yale.");
	expect(preheaderFor(digestOf([duke, at("2", "Duke")], 9, "jobs at Duke"))).toBe("9 new jobs at Duke.");
	const long = (id: string, org: string) => job(id, { org, job_title: "Very long title ".repeat(6) });
	expect(preheaderFor(digestOf([long("1", "Yale"), long("2", "UF"), long("3", "MIT")]))).toBe("From Yale, UF and more.");
});
