import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertButton, AlertForm, isSchoolEmail, targetHeading } from "@/components/alerts/AlertButton";
import { metricKindFor, sendAlertMetric } from "@/components/alerts/metrics";
import type { AlertResolution } from "@/lib/alerts/homeTarget";

const noop = () => {};

describe("AlertForm rendering", () => {
	it("renders exact scope copy, privacy link, and accessible email field for field_state", () => {
		const resolution: AlertResolution = {
			status: "exact",
			target: { kind: "field_state", value: "research/florida", label: "research jobs in Florida" },
		};
		const html = renderToStaticMarkup(createElement(AlertForm, { resolution, accent: "#0A0A0A", onClose: noop }));
		expect(html).toContain("Get research jobs in Florida");
		expect(html).toContain("We&#x27;ll email you on Mondays and Thursdays when we find new matches.");
		expect(html).toContain("Email address");
		expect(html).toContain("Send me job alerts");
		expect(html).toContain('href="/privacy"');
		expect(html).toContain("How we use your email");
		expect(html).not.toContain("challenges.cloudflare.com");
	});

	it("renders explicit empty-match explanation for valid combinations with zero current jobs", () => {
		const resolution: AlertResolution = {
			status: "exact",
			target: { kind: "field_state", value: "research/ohio", label: "research jobs in Ohio" },
			noCurrentMatches: true,
		};
		const html = renderToStaticMarkup(createElement(AlertForm, { resolution, accent: "#0A0A0A", onClose: noop }));
		expect(html).toContain("No jobs match right now.");
		expect(html).toContain("Send me job alerts");
	});

	it("requires explicit choice without rendering an email input or preselecting all jobs", () => {
		const resolution: AlertResolution = {
			status: "choose",
			unsupported: ['skill "Biology"'],
			reason: 'Alerts can\'t save skill "Biology" yet. Choose a supported alert below or cancel.',
			alternatives: [{ kind: "field", value: "research", label: "research jobs", description: "All research jobs" }],
		};
		const html = renderToStaticMarkup(createElement(AlertForm, { resolution, accent: "#0A0A0A", onClose: noop }));
		expect(html).toContain("Choose which alert to follow");
		expect(html).toContain("skill &quot;Biology&quot;");
		expect(html).toContain("Research jobs");
		expect(html).not.toContain('type="email"');
		expect(html).not.toContain("All new jobs");
	});

	it("renders unsupported search without email input and with clear filters action", () => {
		const resolution: AlertResolution = {
			status: "unsupported",
			unsupported: ['search "postdoc"'],
			reason: 'Alerts can\'t save search "postdoc" yet.',
			alternatives: [],
		};
		const html = renderToStaticMarkup(
			createElement(AlertForm, { resolution, accent: "#0A0A0A", onClose: noop, onClearFilters: noop })
		);
		expect(html).toContain("This search can&#x27;t be saved as an alert yet");
		expect(html).toContain("Clear filters");
		expect(html).not.toContain('type="email"');
	});

	it("formats headings and detects .edu school emails", () => {
		expect(targetHeading({ kind: "all", value: "", label: "jobs" })).toBe("Get all new jobs");
		expect(targetHeading({ kind: "field_state", value: "research/florida", label: "research jobs in Florida" })).toBe(
			"Get research jobs in Florida"
		);
		expect(isSchoolEmail("student@ufl.edu")).toBe(true);
		expect(isSchoolEmail("student@ufl.EDU ")).toBe(true);
		expect(isSchoolEmail("person@gmail.com")).toBe(false);
	});
});

describe("popup look", () => {
	afterEach(() => vi.unstubAllEnvs());

	const target = { kind: "field", value: "research", label: "research jobs" } as const;
	const resolutions: AlertResolution[] = [
		{ status: "exact", target, noCurrentMatches: true },
		{ status: "choose", unsupported: ['skill "Biology"'], reason: "x", alternatives: [{ ...target, description: "All research jobs" }] },
		{ status: "unsupported", unsupported: ['search "postdoc"'], reason: "x", alternatives: [] },
	];
	const darkStyle = /dark:|light-dark|color-scheme/;

	it.each(["#0A0A0A", "#4338CA"])("stays light in every state with accent %s", (accent) => {
		vi.stubEnv("NEXT_PUBLIC_ALERTS_ENABLED", "true");
		vi.stubEnv("NEXT_PUBLIC_ALERTS_PATHS", "");
		for (const resolution of resolutions) {
			const form = createElement(AlertForm, { resolution, accent, onClose: noop, onClearFilters: noop });
			expect(renderToStaticMarkup(form)).not.toMatch(darkStyle);
			const button = renderToStaticMarkup(createElement(AlertButton, { resolution, accent }));
			expect(button).toContain("Get free alerts");
			expect(button).not.toMatch(darkStyle);
		}
	});
});

describe("metrics", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("derives coarse metric kind without PII", () => {
		expect(metricKindFor({ status: "exact", target: { kind: "field_state", value: "research/florida", label: "x" } })).toBe(
			"field_state"
		);
		expect(metricKindFor({ status: "unsupported", unsupported: ['search "secret"'], reason: "x", alternatives: [] })).toBe(
			"unsupported"
		);
		expect(
			metricKindFor({
				status: "choose",
				unsupported: [],
				reason: "x",
				alternatives: [
					{ kind: "state", value: "ohio", label: "jobs in Ohio" },
					{ kind: "state", value: "florida", label: "jobs in Florida" },
				],
			})
		).toBe("state");
		expect(
			metricKindFor({
				status: "choose",
				unsupported: [],
				reason: "x",
				alternatives: [
					{ kind: "field", value: "research", label: "research jobs" },
					{ kind: "employer", value: "yale", label: "jobs at Yale" },
				],
			})
		).toBe("unsupported");
	});

	it("posts only event, kind and source JSON to /api/alerts/metrics and swallows errors", async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal("fetch", fetchMock);
		vi.stubGlobal("window", { location: { pathname: "/jobs/research" } });

		sendAlertMetric("open", "field_state");
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/alerts/metrics",
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ event: "open", kind: "field_state", source: "landing" }),
				keepalive: true,
			})
		);

		fetchMock.mockRejectedValueOnce(new Error("offline"));
		expect(() => sendAlertMetric("submit", "employer")).not.toThrow();
	});
});
