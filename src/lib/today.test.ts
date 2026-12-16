import { afterEach, describe, expect, it } from "vitest";
import { daysBefore, getToday } from "./today";

const originalZone = process.env.TZ;
afterEach(() => {
	if (originalZone === undefined) delete process.env.TZ;
	else process.env.TZ = originalZone;
});

describe("getToday", () => {
	it.each([
		["2026-12-16T01:39:00Z", "2026-12-15"],
		["2026-12-16T07:59:59Z", "2026-12-15"],
		["2026-12-16T08:00:00Z", "2026-12-16"],
		["2026-07-01T06:59:59Z", "2026-06-30"],
		["2026-07-01T07:00:00Z", "2026-07-01"],
	])("uses the Pacific date at %s, whatever zone the code runs in", (now, expected) => {
		for (const zone of ["UTC", "America/Los_Angeles", "Asia/Kolkata", "Pacific/Auckland"]) {
			process.env.TZ = zone;
			expect(getToday(new Date(now))).toBe(expected);
		}
	});
});

it.each([
	["2026-08-02", 29, "2026-07-04"],
	["2026-01-15", 29, "2025-12-17"],
	["2026-03-01", 1, "2026-02-28"],
	["2026-03-09", 1, "2026-03-08"],
	["2026-12-16", 0, "2026-12-16"],
])("daysBefore(%s, %i) is %s", (day, count, expected) => {
	expect(daysBefore(day, count)).toBe(expected);
});
