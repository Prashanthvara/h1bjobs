import { describe, expect, it } from "vitest";
import { normalizeOrgName, pickOrgRepresentatives } from "./orgName";

describe("normalizeOrgName", () => {
	it.each([
		["  Yale   University ", "yale university"],
		["St. Jude Children's Hospital", "st jude childrens hospital"],
		["Children’s Hospital", "childrens hospital"],
		["The Johns Hopkins University", "johns hopkins university"],
		["Museum of the City of New York", "museum of the city of new york"],
		["---", ""],
		[null, ""],
	])("turns %j into %j", (name, expected) => {
		expect(normalizeOrgName(name)).toBe(expected);
	});
});

describe("pickOrgRepresentatives", () => {
	it("picks the most common spelling, and the capitalized one on a tie", () => {
		const pick = (...names: Array<string | null>) => [...pickOrgRepresentatives(names).values()];
		expect(pick("Yale Univ.", "yale univ", "yale univ")).toEqual(["yale univ"]);
		expect(pick("yale univ", "Yale Univ", null, " ")).toEqual(["Yale Univ"]);
	});
});
