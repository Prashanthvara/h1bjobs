import { expect, it } from "vitest";
import { parseJobUrlFilters } from "./jobUrlFilters";

it.each([
	["org=++Stanford+University+&range=30d", { org: "Stanford University", dateRange: "30d" }],
	["range=24h", { dateRange: "24h" }],
	["org=+++&range=all-time", {}],
	["", {}],
])("parses %j", (query, expected) => {
	expect(parseJobUrlFilters(new URLSearchParams(query))).toEqual(expected);
});
