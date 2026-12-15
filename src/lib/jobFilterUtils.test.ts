import { describe, expect, it } from "vitest";
import {
	filterJobs,
	filterJobsByOrg,
	getDateRangeOptions,
	getJobLocationOptions,
	getKeywordOptions,
	getOrgOptions,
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
		const dated = [0, 3, 20, 200].map((days) => {
			const date = new Date();
			date.setDate(date.getDate() - days);
			return job({ job_posting_date: date.toLocaleDateString("en-CA") });
		});
		expect(getDateRangeOptions(dated).map((option) => option.label)).toEqual([
			"Last 24 hours (1)",
			"Last 7 days (2)",
			"Last 30 days (3)",
		]);
	});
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
		expect(filterJobs([a, b], { ...none, locations: ["state:NC"] })).toEqual([b]);
	});

	it("matches employers across spellings, and treats blank as unset", () => {
		expect(filterJobsByOrg("yale", [a, b])).toEqual([a]);
		expect(filterJobsByOrg("  ", [a, b])).toEqual([a, b]);
	});

	it("searches employer, skills, location, and department", () => {
		expect(["yale", "sql", "reno", "research"].map((query) => searchJobs([a, b], query))).toEqual([[a], [a], [a], [a]]);
	});
});
