import { expect, test } from "vitest";
import { labelFor, matchesAlert, pageUrl, resolveTarget } from "@/lib/alerts/target";
import { getLandingPages, jobsForPage, type LandingPage } from "@/lib/landingPages";

test("labels", () => {
	expect(labelFor("field", "Clinical Care")).toBe("clinical care jobs");
	expect(labelFor("state", "Ohio")).toBe("jobs in Ohio");
	expect(labelFor("employer", "Yale University")).toBe("jobs at Yale University");
	expect(labelFor("all", "")).toBe("jobs");
});

test("resolveTarget only accepts existing pages", () => {
	const pages: LandingPage[] = [{ kind: "state", name: "Ohio", path: "in/ohio", count: 40 }];
	expect(resolveTarget("state", "ohio", pages)).toEqual({ kind: "state", value: "ohio", label: "jobs in Ohio" });
	expect(resolveTarget("state", "in/ohio", pages)).toBeNull();
	expect(resolveTarget("field", "in/ohio", pages)).toBeNull();
	expect(resolveTarget("state", "mars", pages)).toBeNull();
	expect(resolveTarget("field", "<script>", pages)).toBeNull();
	expect(resolveTarget("all", "", [])).toEqual({ kind: "all", value: "", label: "jobs" });
	expect(resolveTarget("all", "ohio", pages)).toBeNull();
});

test("matchesAlert agrees with jobsForPage", () => {
	const jobs = [
		{ id: 1, org: "JHU", department: "Research, Clinical Care", location: ["Hybrid - Baltimore, MD"] },
		{ id: 2, org: "Yale University", department: "Research", location: ["New Haven, CT"] },
		{ id: 3, org: "The Yale University", department: "Other", location: ["Remote - CT", "Dover, OH"] },
		{ id: 4, org: "JHU", department: "Clinical Care", location: ["Remote - MD"] },
		{ id: 5, org: null, department: null, location: null },
	];
	const pages = getLandingPages(jobs);
	for (const page of pages) {
		const value = page.path.replace(/^(in|at)\//, "");
		const target = { kind: page.kind, value };
		expect(resolveTarget(page.kind, value, pages)).toEqual({ ...target, label: labelFor(page.kind, page.name) });
		const matches = jobs.filter((job) => matchesAlert(target, job));
		expect(matches.map((job) => job.id)).toEqual(jobsForPage(jobs, page).map((job) => job.id));
	}
	expect(jobs.every((job) => matchesAlert({ kind: "all", value: "" }, job))).toBe(true);
});

test("pageUrl adds the kind prefix once and links all jobs to the root", () => {
	const site = "https://example.org";
	expect(pageUrl(site, "all", "")).toBe(site + "/");
	expect(pageUrl(site, "field", "clinical-care")).toBe(site + "/jobs/clinical-care");
	expect(pageUrl(site + "/", "state", "ohio")).toBe(site + "/jobs/in/ohio");
	expect(pageUrl(site, "employer", "yale-university")).toBe(site + "/jobs/at/yale-university");
});
