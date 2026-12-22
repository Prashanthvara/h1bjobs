import { expect, test } from "vitest";
import { fieldStateLabel, labelFor, matchesAlert, pageUrl, parseFieldStateValue, resolveTarget } from "@/lib/alerts/target";
import { filterJobs } from "@/lib/jobFilterUtils";
import type { Job } from "@/lib/jobTypes";
import { getLandingPages, jobsForPage, type LandingPage } from "@/lib/landingPages";

test("labels", () => {
	expect(labelFor("field", "Clinical Care")).toBe("clinical care jobs");
	expect(labelFor("state", "Ohio")).toBe("jobs in Ohio");
	expect(labelFor("employer", "Yale University")).toBe("jobs at Yale University");
	expect(labelFor("field_state", "Research/Florida")).toBe("research jobs in Florida");
	expect(fieldStateLabel("Clinical Care", "North Carolina")).toBe("clinical care jobs in North Carolina");
	expect(labelFor("all", "")).toBe("jobs");
});

test("parseFieldStateValue requires exactly two non-empty segments", () => {
	expect(parseFieldStateValue("research/florida")).toEqual({ fieldSlug: "research", stateSlug: "florida" });
	expect(parseFieldStateValue("")).toBeNull();
	expect(parseFieldStateValue("research")).toBeNull();
	expect(parseFieldStateValue("research/")).toBeNull();
	expect(parseFieldStateValue("/florida")).toBeNull();
	expect(parseFieldStateValue("research/in/florida")).toBeNull();
	expect(parseFieldStateValue("a/b/c")).toBeNull();
});

test("resolveTarget only accepts existing pages and validates field_state facets separately", () => {
	const pages: LandingPage[] = [
		{ kind: "field", name: "Research", path: "research", count: 40 },
		{ kind: "state", name: "Ohio", path: "in/ohio", count: 40 },
		{ kind: "state", name: "Florida", path: "in/florida", count: 2 },
	];
	expect(resolveTarget("state", "ohio", pages)).toEqual({ kind: "state", value: "ohio", label: "jobs in Ohio" });
	expect(resolveTarget("state", "in/ohio", pages)).toBeNull();
	expect(resolveTarget("field", "in/ohio", pages)).toBeNull();
	expect(resolveTarget("state", "mars", pages)).toBeNull();
	expect(resolveTarget("field", "<script>", pages)).toBeNull();
	expect(resolveTarget("all", "", [])).toEqual({ kind: "all", value: "", label: "jobs" });
	expect(resolveTarget("all", "ohio", pages)).toBeNull();
	expect(resolveTarget("field_state", "research/florida", pages)).toEqual({
		kind: "field_state",
		value: "research/florida",
		label: "research jobs in Florida",
	});
	expect(resolveTarget("field_state", "research/mars", pages)).toBeNull();
	expect(resolveTarget("field_state", "facilities/florida", pages)).toBeNull();
	expect(resolveTarget("field_state", "research/in/florida", pages)).toBeNull();
	expect(resolveTarget("field_state", "research", pages)).toBeNull();
});

test("matchesAlert agrees with jobsForPage and filterJobs across location and field formats", () => {
	const jobs = [
		{ job_id: "1", org: "JHU", department: "Research, Clinical Care", location: ["Hybrid - Baltimore, MD"] },
		{ job_id: "2", org: "Yale University", department: "Research", location: ["New Haven, CT"] },
		{ job_id: "3", org: "The Yale University", department: "Other", location: ["Remote - CT", "Dover, OH"] },
		{ job_id: "4", org: "JHU", department: "Clinical Care", location: ["Remote - MD"] },
		{ job_id: "5", org: "UF", department: ["research"], location: "Gainesville, FL" },
		{ job_id: "6", org: "UF", department: "Research", location: ["Remote - FL", "Remote - US"] },
		{ job_id: "7", org: null, department: null, location: null },
	] as unknown as Job[];
	const pages = getLandingPages(jobs);
	for (const page of pages) {
		const value = page.path.replace(/^(in|at)\//, "");
		const target = { kind: page.kind, value };
		expect(resolveTarget(page.kind, value, pages)).toEqual({ ...target, label: labelFor(page.kind, page.name) });
		const matches = jobs.filter((job) => matchesAlert(target, job));
		expect(matches.map((job) => job.job_id)).toEqual(jobsForPage(jobs, page).map((job) => job.job_id));
	}
	expect(jobs.every((job) => matchesAlert({ kind: "all", value: "" }, job))).toBe(true);

	const researchFl = { kind: "field_state" as const, value: "research/florida" };
	expect(jobs.filter((job) => matchesAlert(researchFl, job)).map((job) => job.job_id)).toEqual(["5", "6"]);
	expect(
		filterJobs(jobs, { locations: ["state:FL"], department: "Research", search: "" }).map((job) => job.job_id)
	).toEqual(["5", "6"]);
	expect(matchesAlert({ kind: "field_state", value: "research/in/florida" }, jobs[4])).toBe(false);
	expect(matchesAlert({ kind: "field_state", value: "other/connecticut" }, jobs[2])).toBe(false);

	// Valid combination with empty intersection (no Florida clinical care jobs in fixture).
	const clinicalFl = resolveTarget("field_state", "clinical-care/florida", pages);
	expect(clinicalFl).toEqual({
		kind: "field_state",
		value: "clinical-care/florida",
		label: "clinical care jobs in Florida",
	});
	expect(jobs.filter((job) => matchesAlert(clinicalFl!, job))).toEqual([]);
});

test("pageUrl adds the kind prefix once, builds ?state= for field_state, and links all jobs to the root", () => {
	const site = "https://example.org";
	expect(pageUrl(site, "all", "")).toBe(site + "/");
	expect(pageUrl(site, "field", "clinical-care")).toBe(site + "/jobs/clinical-care");
	expect(pageUrl(site + "/", "state", "ohio")).toBe(site + "/jobs/in/ohio");
	expect(pageUrl(site, "employer", "yale-university")).toBe(site + "/jobs/at/yale-university");
	expect(pageUrl(site, "field_state", "research/florida")).toBe(site + "/jobs/research?state=FL");
	expect(pageUrl(site + "/", "field_state", "clinical-care/new-york")).toBe(site + "/jobs/clinical-care?state=NY");
});
