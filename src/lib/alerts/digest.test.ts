import { expect, test } from "vitest";
import { buildDigest, subjectFor } from "@/lib/alerts/digest";
import type { DigestJob, SubscriberAlert } from "@/lib/alerts/types";

const site = "https://example.org";
const last_cutoff_at = "2026-12-14T11:00:00Z";
const research: SubscriberAlert = { kind: "field", value: "research", label: "research jobs", last_cutoff_at };
const ohio: SubscriberAlert = { kind: "state", value: "ohio", label: "jobs in Ohio", last_cutoff_at };
const jhu: SubscriberAlert = { kind: "employer", value: "jhu", label: "jobs at JHU", last_cutoff_at };

function job(job_id: string, fields: Partial<DigestJob> = {}): DigestJob {
	return {
		job_id, job_title: "Research Data Analyst", org: "Johns Hopkins University", department: "Research",
		location: null, url: null, first_seen_at: "2026-12-15T11:00:00Z", ...fields,
	};
}

test("dedupes across alerts and keeps first alert", () => {
	const shared = job("1", { org: "JHU" });
	const other = job("2", { org: "JHU", department: "Finance" });
	expect(buildDigest([research, jhu, ohio], [shared, other], site)).toEqual({
		total: 2,
		shown: 2,
		sections: [
			{ label: research.label, pageUrl: site + "/jobs/research", total: 1, jobs: [shared] },
			{ label: jhu.label, pageUrl: site + "/jobs/at/jhu", total: 1, jobs: [other] },
		],
	});
});

test("caps at 8 for one alert and 10 for two, round-robin", () => {
	const jobs = Array.from({ length: 20 }, (_, i) => job(`r${i}`));
	const local = Array.from({ length: 20 }, (_, i) => job(`o${i}`, { department: null, location: ["Dover, OH"] }));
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
	expect(three.sections.map((s) => s.jobs.length)).toEqual([4, 3, 3]);
	expect(buildDigest([research, ohio], jobs, site).shown).toBe(10);
});

test("only jobs newer than each alert's cutoff", () => {
	const early = { ...jhu, last_cutoff_at: "2026-12-13T11:00:00Z" };
	const boundary = job("1", { org: "JHU", first_seen_at: "2026-12-14T06:00:00-05:00" });
	const old = job("2", { org: "JHU", first_seen_at: early.last_cutoff_at });
	const recent = job("3", { org: "JHU" });
	const digest = buildDigest([research, early], [boundary, old, recent], site);
	expect(digest.sections.map((s) => s.jobs)).toEqual([[recent], [boundary]]);
});

test("orders by newest first_seen_at then descending job_id", () => {
	const newest = job("a", { first_seen_at: "2026-12-16T11:00:00Z" });
	const jobs = [job("b"), newest, job("c")];
	const digest = buildDigest([research], jobs, site);
	expect(digest.sections[0].jobs.map((j) => j.job_id)).toEqual(["a", "c", "b"]);
});

test("preserves Postgres microseconds at the cutoff and when sorting", () => {
	const alert = { ...research, last_cutoff_at: "2026-12-14T11:00:00.123456Z" };
	const jobs = [
		job("c", { first_seen_at: alert.last_cutoff_at }),
		job("b", { first_seen_at: "2026-12-14T11:00:00.123457+00:00" }),
		job("a", { first_seen_at: "2026-12-14T11:00:00.12346Z" }),
	];
	const digest = buildDigest([alert], jobs, site);
	expect(digest.sections.flatMap((s) => s.jobs.map((j) => j.job_id))).toEqual(["a", "b"]);
});

test("no matching jobs gives total 0 and no sections", () => {
	expect(buildDigest([ohio], [job("1")], site)).toEqual({ total: 0, shown: 0, sections: [] });
});

test("subject drops the employer when it is not listed", () => {
	const digest = buildDigest([research], [job("1", { org: null })], site);
	expect(subjectFor(digest)).toBe("Research Data Analyst");
	expect(subjectFor({ ...digest, total: 3 })).toBe("Research Data Analyst + 2 more");
});

test("subject trims to 70 chars and handles one job", () => {
	const digest = buildDigest([research], [job("1")], site);
	expect(subjectFor(digest)).toBe("Research Data Analyst at Johns Hopkins University");
	expect(subjectFor({ ...digest, total: 127 })).toBe("Research Data Analyst at Johns Hopkins University + 126 more");
	const lead = digest.sections[0].jobs[0];
	lead.job_title = "x".repeat(120);
	lead.org = "Org";
	const subject = subjectFor({ ...digest, total: 4 });
	expect(subject.length).toBeLessThanOrEqual(70);
	expect(subject.endsWith("… at Org + 3 more")).toBe(true);
	lead.org = "y".repeat(100);
	expect(subjectFor(digest).length).toBeLessThanOrEqual(70);
});
