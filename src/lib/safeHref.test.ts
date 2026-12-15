import { describe, expect, it } from "vitest";
import { safeHref } from "./safeHref";

describe("safeHref", () => {
	it.each([
		"https://example.com/jobs?id=1&ref=a#section",
		"http://example.com",
		"/logos/Mayo-Clinic.png",
	])("allows %s unchanged", (url) => {
		expect(safeHref(url)).toBe(url);
		expect(safeHref(`  ${url} `)).toBe(url);
	});

	it.each([
		"javascript:alert(1)",
		"  JaVaScRiPt:alert(1)",
		"java\tscript:alert(1)",
		"java\nscript:alert(1)",
		"java\u0000script:alert(1)",
		"java\u007fscript:alert(1)",
		"https:javascript:alert(1)",
		"data:text/html,<script>alert(1)</script>",
		"vbscript:msgbox(1)",
		"//evil.com",
		"/\\evil.com",
		"/\t/evil.com",
		"\\\\evil.com",
		"\\/evil.com",
		"example.com",
		"   ",
		"",
		null,
		undefined,
	])("blocks %j", (url) => {
		expect(safeHref(url)).toBe("");
	});
});
