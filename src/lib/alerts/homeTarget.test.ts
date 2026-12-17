import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertButton } from "@/components/alerts/AlertButton";
import { homeAlertTarget, pageAlertTarget } from "@/lib/alerts/homeTarget";
import { resolveTarget } from "@/lib/alerts/target";
import type { LandingPage } from "@/lib/landingPages";

const pages: LandingPage[] = [
	{ kind: "field", name: "Research", path: "research", count: 40 },
	{ kind: "state", name: "Ohio", path: "in/ohio", count: 10 },
	{ kind: "employer", name: "Yale University", path: "at/yale-university", count: 3 },
];
const all = { kind: "all", value: "", label: "jobs" } as const;

it.each(pages)("sends the server's accepted value for $path", (page) => {
	const target = pageAlertTarget(page);
	expect(resolveTarget(target.kind, target.value, pages)).toEqual(target);
});

describe("homeAlertTarget", () => {
	it("defaults to all jobs with no filters", () => {
		expect(homeAlertTarget({ locations: [], search: "" }, pages)).toEqual(all);
	});

	it("targets a single department", () => {
		expect(homeAlertTarget({ department: "Research" }, pages)).toEqual({
			kind: "field", value: "research", label: "research jobs",
		});
	});

	it("maps the state filter code to an unprefixed page value, even below 25 jobs", () => {
		expect(homeAlertTarget({ locations: ["state:OH"] }, pages)).toEqual({
			kind: "state", value: "ohio", label: "jobs in Ohio",
		});
	});

	it("matches employer spellings like the job filters and uses the page label", () => {
		expect(homeAlertTarget({ org: "YALE UNIVERSITY" }, pages)).toEqual({
			kind: "employer", value: "yale-university", label: "jobs at Yale University",
		});
	});

	it.each([
		{ department: ["Research", "Nursing"] },
		{ org: ["Yale University", "Other"] },
		{ locations: ["state:OH", "state:NY"] },
		{ locations: ["city:Columbus, OH"] },
		{ locations: ["state:XX"] },
		{ locations: ["state:constructor"] },
		{ department: "Unknown" },
		{ search: "lab" },
		{ department: "Research", search: "lab" },
		{ department: "Research", keyword: "Biology" },
		{ org: "Yale University", dateRange: "7d" as const },
		{ org: "Yale University", locations: ["state:OH"] },
		{ department: "Research", org: "Yale University" },
	])("falls back to all jobs for %j", (filters) => {
		expect(homeAlertTarget(filters, pages)).toEqual(all);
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
		const html = renderToStaticMarkup(createElement(AlertButton, { ...all, accent: "#0A0A0A" }));
		if (visible) expect(html).toContain("Get alerts");
		else expect(html).toBe("");
		expect(html).not.toContain("challenges.cloudflare.com");
	});
});
