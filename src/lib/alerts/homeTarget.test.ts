import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertButton } from "@/components/alerts/AlertButton";
import { pageAlertTarget, resolveHomeAlert, resolveLandingAlert } from "@/lib/alerts/homeTarget";
import { resolveTarget } from "@/lib/alerts/target";
import type { LandingPage } from "@/lib/landingPages";

const researchPage: LandingPage = { kind: "field", name: "Research", path: "research", count: 40 };
const ohioPage: LandingPage = { kind: "state", name: "Ohio", path: "in/ohio", count: 10 };
const floridaPage: LandingPage = { kind: "state", name: "Florida", path: "in/florida", count: 9 };
const nyPage: LandingPage = { kind: "state", name: "New York", path: "in/new-york", count: 12 };
const yalePage: LandingPage = { kind: "employer", name: "Yale University", path: "at/yale-university", count: 3 };

const pages: LandingPage[] = [researchPage, ohioPage, floridaPage, nyPage, yalePage];
const all = { kind: "all", value: "", label: "jobs" } as const;

it.each(pages)("sends the server's accepted value for $path", (page) => {
	const target = pageAlertTarget(page);
	expect(resolveTarget(target.kind, target.value, pages)).toEqual(target);
});

describe("resolveHomeAlert", () => {
	it("offers all new jobs explicitly when unfiltered", () => {
		expect(resolveHomeAlert({ locations: [], search: "" }, pages)).toEqual({
			status: "exact",
			target: all,
		});
	});

	it("targets a single department, state (even <25 jobs), or employer across spellings", () => {
		expect(resolveHomeAlert({ department: "Research" }, pages)).toEqual({
			status: "exact",
			target: { kind: "field", value: "research", label: "research jobs" },
		});
		expect(resolveHomeAlert({ locations: ["state:OH"] }, pages)).toEqual({
			status: "exact",
			target: { kind: "state", value: "ohio", label: "jobs in Ohio" },
		});
		expect(resolveHomeAlert({ org: "YALE UNIVERSITY" }, pages)).toEqual({
			status: "exact",
			target: { kind: "employer", value: "yale-university", label: "jobs at Yale University" },
		});
	});

	it("targets field_state for research + Florida", () => {
		const res = resolveHomeAlert({ department: "Research", locations: ["state:FL"] }, pages);
		expect(res).toEqual({
			status: "exact",
			target: { kind: "field_state", value: "research/florida", label: "research jobs in Florida" },
		});
	});

	it("allows valid field_state with zero current matches and flags noCurrentMatches", () => {
		expect(resolveHomeAlert({ department: "Research", locations: ["state:OH"] }, pages, { matchCount: 0 })).toEqual({
			status: "exact",
			target: { kind: "field_state", value: "research/ohio", label: "research jobs in Ohio" },
			noCurrentMatches: true,
		});
	});

	it.each([
		[{ department: "Research", keyword: "Biology" }, ['skill "Biology"'], ["field:research"]],
		[{ department: "Research", search: "lab" }, ['search "lab"'], ["field:research"]],
		[{ locations: ["state:OH", "state:NY"] }, [], ["state:ohio", "state:new-york"]],
		[{ locations: ["city:Columbus, OH"] }, ['city "Columbus, OH"'], ["state:ohio"]],
		[{ department: "Research", locations: ["city:Gainesville, FL"] }, ['city "Gainesville, FL"'], ["field_state:research/florida"]],
		[{ department: "Research", org: "Yale University" }, [], ["field:research", "employer:yale-university"]],
		[{ org: "Yale University", dateRange: "7d" }, ["date range filter"], ["employer:yale-university"]],
	] as const)("asks for a choice, and never offers all jobs, for %j", (filters, unsupported, choices) => {
		const res = resolveHomeAlert(filters as unknown as Parameters<typeof resolveHomeAlert>[0], pages);
		expect(res).toMatchObject({ status: "choose", unsupported });
		if (res.status === "choose") expect(res.alternatives.map((a) => `${a.kind}:${a.value}`)).toEqual(choices);
	});

	it.each([
		{ locations: ["state:XX"] },
		{ locations: ["state:constructor"] },
		{ department: "Unknown" },
		{ search: "lab" },
		{ keyword: "Python" },
	])("returns unsupported with no silent fallback for %j", (filters) => {
		const res = resolveHomeAlert(filters, pages);
		expect(res.status).toBe("unsupported");
		if (res.status === "unsupported") expect(res.alternatives).toEqual([]);
	});
});

describe("resolveLandingAlert", () => {
	it("merges landing page fixed criteria with local state/field filters", () => {
		expect(resolveLandingAlert(researchPage, { locations: ["state:FL"] }, pages)).toEqual({
			status: "exact",
			target: { kind: "field_state", value: "research/florida", label: "research jobs in Florida" },
		});
		expect(resolveLandingAlert(floridaPage, { department: "Research" }, pages)).toEqual({
			status: "exact",
			target: { kind: "field_state", value: "research/florida", label: "research jobs in Florida" },
		});
		const withSearch = resolveLandingAlert(researchPage, { search: "bio" }, pages);
		expect(withSearch.status).toBe("choose");
		if (withSearch.status === "choose") {
			expect(withSearch.alternatives.map((a) => `${a.kind}:${a.value}`)).toEqual(["field:research"]);
		}
		const employerAndField = resolveLandingAlert(yalePage, { department: "Research" }, pages);
		expect(employerAndField.status).toBe("choose");
	});
});

describe("AlertButton launch gate", () => {
	afterEach(() => vi.unstubAllEnvs());

	it.each([
		["production", undefined, "key", false],
		["development", "false", undefined, false],
		["production", "true", undefined, false],
		["development", "true", undefined, true],
		["production", "true", "key", true],
	] as const)("environment %s, flag %s, key %s", (mode, enabled, key, visible) => {
		vi.stubEnv("NODE_ENV", mode);
		vi.stubEnv("NEXT_PUBLIC_ALERTS_ENABLED", enabled);
		vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", key);
		const html = renderToStaticMarkup(createElement(AlertButton, { resolution: { status: "exact", target: all }, accent: "#0A0A0A" }));
		if (visible) expect(html).toContain("Get free alerts");
		else expect(html).toBe("");
		expect(html).not.toContain("challenges.cloudflare.com");
	});
});
