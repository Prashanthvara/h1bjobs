import { describe, expect, it } from "vitest";
import type { Company } from "./companyTypes";
import { filterCompanies, getCompanyLocationOptions, getCompanyOptions, searchCompanies } from "./filterUtils";

const company = (name: string, location: string, jobtitles: string, department: string) =>
	({ name, location, jobtitles, department, tags: "Research" }) as Company;

const yale = company("Yale", "New Haven, CT", "Postdoc, Nurse", "Research");
const umich = company("Michigan", "Ann Arbor, MI", "Nurse, Nurse", "Research, Clinical Care");
const all = [yale, umich];

describe("company filters", () => {
	it("counts each company once per option, most common first", () => {
		expect(getCompanyOptions(all, "jobtitles").map((o) => o.label)).toEqual(["Nurse (2)", "Postdoc (1)"]);
	});

	it("groups cities under their state, without counts", () => {
		expect(getCompanyLocationOptions([umich])).toEqual([
			{
				label: "Michigan",
				options: [
					{ value: "state:MI", label: "Michigan" },
					{ value: "city:Ann Arbor, MI", label: "Ann Arbor, MI" },
				],
			},
		]);
	});

	it("combines filters and can skip one", () => {
		const filters = { location: "state:MI", role: "Postdoc" };
		expect(filterCompanies(all, filters)).toEqual([]);
		expect(filterCompanies(all, filters, "role")).toEqual([umich]);
		expect(filterCompanies(all, { location: "city:New Haven, CT" })).toEqual([yale]);
		expect(filterCompanies(all, { department: "Clinical Care" })).toEqual([umich]);
	});

	it("searches names, roles, departments, and tags", () => {
		expect(searchCompanies(all, "yale")).toEqual([yale]);
		expect(searchCompanies(all, "clinical")).toEqual([umich]);
		expect(searchCompanies(all, "RESEARCH")).toEqual(all);
	});

	it("still finds a company with no roles listed, by its other details", () => {
		const duke = { ...company("Duke", "Durham, NC", "", "Research"), jobtitles: null };
		expect(searchCompanies([duke, yale], "nurse")).toEqual([yale]);
		expect(searchCompanies([duke, yale], "duke")).toEqual([duke]);
		expect(filterCompanies([duke, yale], { role: "Nurse" })).toEqual([yale]);
		expect(getCompanyOptions([duke, yale], "jobtitles").map((o) => o.value)).toEqual(["Nurse", "Postdoc"]);
	});
});
