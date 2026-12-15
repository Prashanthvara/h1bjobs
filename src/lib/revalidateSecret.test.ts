import { expect, it } from "vitest";
import { extractSecret } from "./revalidateSecret";

it.each([
	["Bearer abc", null, "abc"],
	["bearer   abc  ", null, "abc"],
	["Bearer header", "query", "header"],
	["Basic abc", null, ""],
	[null, "query", "query"],
	[null, null, ""],
])("header %j and query %j give %j", (authorization, query, expected) => {
	expect(extractSecret(new Headers(authorization ? { authorization } : {}), query)).toBe(expected);
});
