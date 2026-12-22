import { describe, expect, it } from "vitest";
import { parseStateCode, splitList, stateCodeForName, stateNameForCode } from "./facets";
import {
	filterJobs,
	filterJobsByOrg,
	getDateRangeOptions,
	getJobLocationOptions,
	getKeywordOptions,
	getOrgOptions,
	isNewJob,
	jobMatchesField,
	parseLandingStateParam,
	searchJobs,
} from "./jobFilterUtils";
import type { Job } from "./jobTypes";

const job = (fields: Partial<Job>) => fields as Job;
const none = { locations: [], search: "" };

describe("dropdown options", () => {
	it("counts a job once per state, even when it lists two of its cities", () => {
		const jobs = [job({ location: ["Ann Arbor, MI", "Detroit, MI"] }), job({ location: ["Detroit, MI", "Remote"] })];
		expect(getJobLocationOptions(jobs)).toEqual([
			{
				label: "Michigan",
				options: [
					{ value: "state:MI", label: "Michigan", count: 2 },
					{ value: "city:Ann Arbor, MI", label: "Ann Arbor, MI", count: 1 },
					{ value: "city:Detroit, MI", label: "Detroit, MI", count: 2 },
				],
			},
		]);
	});

	it("sorts by count, then name", () => {
		const jobs = [job({ keywords: ["SQL", "R"] }), job({ keywords: "SQL, Python" })];
		expect(getKeywordOptions(jobs).map((option) => option.label)).toEqual(["SQL (2)", "Python (1)", "R (1)"]);
	});

	it("merges employer spellings and skips blanks", () => {
		const jobs = [job({ org: "Yale" }), job({ org: "Yale" }), job({ org: "the yale" }), job({ org: null })];
		expect(getOrgOptions(jobs)).toEqual([{ value: "Yale", label: "Yale", count: 3 }]);
	});

	it("counts each date range", () => {
		const today = "2026-12-15";
		const dated = ["2026-12-15", "2026-12-14", "2026-12-13", "2026-12-09", "2026-12-08", "2026-11-16", "2026-11-15", null].map(
			(job_posting_date) => job({ job_posting_date })
		);
		expect(getDateRangeOptions(dated, today)).toEqual([
			{ value: "24h", label: "Last 24 hours", count: 2 },
			{ value: "7d", label: "Last 7 days", count: 4 },
			{ value: "30d", label: "Last 30 days", count: 6 },
		]);
	});
});

it("labels jobs posted today or yesterday as new", () => {
	const dates = ["2026-12-16", "2026-12-15", "2026-12-14", "2026-12-13", null];
	expect(dates.map((date) => isNewJob(date, "2026-12-15"))).toEqual([false, true, true, false, false]);
});

describe("filters", () => {
	const a = job({ job_id: "a", org: "The Yale", keywords: ["SQL"], department: "Research, Data", location: ["Reno, NV", "Remote - NC"] });
	const b = job({ job_id: "b", org: "Duke", keywords: ["R"], department: "Data", location: "Durham, NC" });

	it("returns the same array when nothing is set", () => {
		const jobs = [a, b];
		expect(filterJobs(jobs, none)).toBe(jobs);
		expect(searchJobs(jobs, "")).toBe(jobs);
	});

	it("applies every filter, and can skip one", () => {
		const filters = { ...none, department: "Data", keyword: "SQL", locations: ["state:NC", "city:Reno, NV"] };
		expect(filterJobs([a, b], filters)).toEqual([a]);
		expect(filterJobs([a, b], filters, "keyword")).toEqual([a, b]);
		// Both dash ("Remote - NC") and comma ("Durham, NC") formats match state:NC, agreeing with landing pages and email alerts.
		expect(filterJobs([a, b], { ...none, locations: ["state:NC"] })).toEqual([a, b]);
	});

	it("matches departments case-insensitively and across spellings", () => {
		const c = job({ job_id: "c", department: ["research", "Clinical Care"], location: null });
		expect(jobMatchesField(c.department, "Research")).toBe(true);
		expect(jobMatchesField(c.department, "clinical care")).toBe(true);
		expect(jobMatchesField(null, "Research")).toBe(false);
		expect(filterJobs([a, b, c], { ...none, department: "Research" })).toEqual([a, c]);
	});

	it("matches states across comma, dash, en-dash, string, array, and missing values", () => {
		expect(parseStateCode("Ann Arbor, MI")).toBe("MI");
		expect(parseStateCode("Hybrid - Baltimore, MD")).toBe("MD");
		expect(parseStateCode("Remote - OH")).toBe("OH");
		expect(parseStateCode("Remote – FL")).toBe("FL");
		expect(parseStateCode("Remote - US")).toBeNull();
		expect(parseStateCode("Abu Dhabi, AE")).toBeNull();
		expect(parseStateCode(null)).toBeNull();
		expect(stateNameForCode("fl")).toBe("Florida");
		expect(stateNameForCode("constructor")).toBeNull();
		expect(stateCodeForName("Florida")).toBe("FL");
		const inFlorida = [job({ location: "Gainesville, FL" }), job({ location: ["Remote - US", "Remote - FL"] })];
		expect(filterJobs([...inFlorida, job({ location: null })], { ...none, locations: ["state:FL"] })).toEqual(inFlorida);
		expect(filterJobs(inFlorida, { ...none, locations: ["state:XX"] })).toEqual([]);
		expect(splitList(["Research", null as unknown as string, "  "])).toEqual(["Research"]);
	});

	it("includes dash-format states in location dropdown options", () => {
		const jobs = [job({ location: ["Reno, NV", "Remote - NC"] }), job({ location: "Durham, NC" })];
		expect(getJobLocationOptions(jobs)).toEqual([
			{
				label: "North Carolina",
				options: [
					{ value: "state:NC", label: "North Carolina", count: 2 },
					{ value: "city:Durham, NC", label: "Durham, NC", count: 1 },
					{ value: "city:Remote - NC", label: "Remote - NC", count: 1 },
				],
			},
			{
				label: "Nevada",
				options: [
					{ value: "state:NV", label: "Nevada", count: 1 },
					{ value: "city:Reno, NV", label: "Reno, NV", count: 1 },
				],
			},
		]);
	});

	it("matches employers across spellings, and treats blank as unset", () => {
		expect(filterJobsByOrg("yale", [a, b])).toEqual([a]);
		expect(filterJobsByOrg("  ", [a, b])).toEqual([a, b]);
	});

	it("searches employer, skills, location, and department", () => {
		expect(["yale", "sql", "reno", "research"].map((query) => searchJobs([a, b], query))).toEqual([[a], [a], [a], [a]]);
	});
});

describe("parseLandingStateParam", () => {
	it("handles missing, valid, and broken ?state= parameters", () => {
		expect(parseLandingStateParam(new URLSearchParams(""))).toEqual({ status: "none" });
		expect(parseLandingStateParam(new URLSearchParams("state=FL"))).toEqual({ status: "valid", code: "FL", name: "Florida" });
		expect(parseLandingStateParam(new URLSearchParams("state=fl"))).toEqual({ status: "valid", code: "FL", name: "Florida" });
		expect(parseLandingStateParam(new URLSearchParams("state="))).toEqual({ status: "invalid", raw: "" });
		expect(parseLandingStateParam(new URLSearchParams("state=XX"))).toEqual({ status: "invalid", raw: "XX" });
		expect(parseLandingStateParam(new URLSearchParams("state=constructor"))).toEqual({ status: "invalid", raw: "constructor" });
		expect(parseLandingStateParam(new URLSearchParams("state=FL&state=NY"))).toEqual({ status: "invalid", raw: "FL, NY" });
	});
});
