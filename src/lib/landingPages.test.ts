import { describe, expect, it } from "vitest";
import type { Company } from "./companyTypes";
import type { Job } from "./jobTypes";
import {
	getLandingPages,
	hiringEmployers,
	isListed,
	jobsForPage,
	MIN_LISTED_JOBS,
	slugForName,
	stateCodeForSlug,
	stateNameForSlug,
	stateSlug,
} from "./landingPages";

const job = (fields: Partial<Job>) => fields as Job;
const company = (fields: Partial<Company>) => fields as Company;
const paths = (jobs: Job[]) => getLandingPages(jobs).map((page) => page.path);

describe("getLandingPages", () => {
	it("gives each field, state, and employer its own address", () => {
		const jobs = [job({ org: "St. Jude Children's Hospital", department: "Data & Analytics", location: ["Memphis, TN"] })];
		expect(getLandingPages(jobs)).toEqual([
			{ kind: "field", name: "Data & Analytics", path: "data-analytics", count: 1 },
			{ kind: "state", name: "Tennessee", path: "in/tennessee", count: 1 },
			{ kind: "employer", name: "St. Jude Children's Hospital", path: "at/st-jude-childrens-hospital", count: 1 },
		]);
	});

	it("merges spellings of one employer under the most common one", () => {
		const jobs = ["Yale University", "Yale University", "the yale university"].map((org) => job({ org }));
		expect(getLandingPages(jobs)).toEqual([
			{ kind: "employer", name: "Yale University", path: "at/yale-university", count: 3 },
		]);
	});

	it("counts a job once per state and puts in-state remote jobs in that state", () => {
		const jobs = [job({ location: ["Columbus, OH", "Dover, OH"] }), job({ location: ["Remote - OH"] })];
		expect(getLandingPages(jobs)).toEqual([{ kind: "state", name: "Ohio", path: "in/ohio", count: 2 }]);
	});

	it("makes no page for places that aren't US states, or for fields that rarely lead to an H-1B", () => {
		expect(paths([job({ location: ["Remote - US", "Remote", "Abu Dhabi, AE"], department: "Facilities, Other" })])).toEqual([]);
	});

	it("puts the pages with the most jobs first", () => {
		const jobs = ["Finance", "Research", "Research"].map((department) => job({ department }));
		expect(paths(jobs)).toEqual(["research", "finance"]);
	});
});

it("lists only pages with enough jobs to be useful", () => {
	const page = { kind: "field", name: "Research", path: "research" } as const;
	expect(isListed({ ...page, count: MIN_LISTED_JOBS })).toBe(true);
	expect(isListed({ ...page, count: MIN_LISTED_JOBS - 1 })).toBe(false);
});

it("shows exactly the jobs each page counted", () => {
	const jobs = [
		job({ org: "Yale", department: "Research, Finance", location: ["New Haven, CT"] }),
		job({ org: "The Yale", department: ["Research"], location: ["Remote - CT", "Reno, NV"] }),
		job({ org: "Duke", department: null, location: "Durham, NC" }),
	];
	for (const page of getLandingPages(jobs)) expect(jobsForPage(jobs, page)).toHaveLength(page.count);
	expect(jobsForPage(jobs, { kind: "state", name: "Connecticut", path: "in/connecticut", count: 2 })).toEqual(jobs.slice(0, 2));
});

it("ranks hiring employers by jobs and attaches their sponsorship record", () => {
	const yale = company({ name: "Yale University", h1b_approvals: 207 });
	const jobs = ["Duke", "yale university", "Yale University"].map((org) => job({ org }));
	expect(hiringEmployers(jobs, [yale])).toEqual([
		{ name: "Yale University", path: "at/yale-university", count: 2, company: yale },
		{ name: "Duke", path: "at/duke", count: 1, company: undefined },
	]);
});

it("maps state codes, names, and slugs consistently", () => {
	expect(slugForName("Data & Analytics")).toBe("data-analytics");
	expect(stateSlug("FL")).toBe("florida");
	expect(stateSlug("dc")).toBe("district-of-columbia");
	expect(stateSlug("XX")).toBeNull();
	expect(stateCodeForSlug("florida")).toBe("FL");
	expect(stateCodeForSlug("new-york")).toBe("NY");
	expect(stateCodeForSlug("mars")).toBeNull();
	expect(stateNameForSlug("florida")).toBe("Florida");
});
