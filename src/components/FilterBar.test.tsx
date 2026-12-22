import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resolveHomeAlert } from "@/lib/alerts/homeTarget";
import { changeHomeFilters } from "@/lib/jobFilterUtils";
import { hasActiveJobFilters } from "@/lib/jobRanking";
import type { Job, JobFilterState } from "@/lib/jobTypes";
import { CHROME, openTab, startChrome } from "../../scripts/ui-check.mjs";
import { FilterBar } from "./FilterBar";
import { HomeClient } from "./HomeClient";

const none: JobFilterState = { locations: [], search: "" };
const today = "2026-12-22";

function render(props: Partial<Parameters<typeof FilterBar>[0]> = {}) {
	return renderToStaticMarkup(
		<FilterBar
			subject="jobs"
			searchLabel="Search jobs"
			searchPlaceholder="Title or skill"
			searchQuery=""
			onSearchChange={() => {}}
			filters={<button>Location</button>}
			summary="99 added yesterday"
			{...props}
		/>
	);
}

describe("FilterBar", () => {
	it("has one search box, with a label", () => {
		const inputs = render().match(/<input[^>]*>/g);
		expect(inputs).toHaveLength(1);
		expect(inputs![0]).toContain('aria-label="Search jobs"');
	});

	it("has a Filters button that starts closed and points at the filters", () => {
		const markup = render();
		const [, id] = markup.match(/<button[^>]*aria-expanded="false"[^>]*aria-controls="([^"]+)"/)!;
		expect(markup).toMatch(new RegExp(`id="${id}"[^>]*><button>Location</button>`));
	});

	it("offers to clear only what is set", () => {
		expect(render()).not.toContain("Clear");
		expect(render({ searchQuery: "nurse" })).toMatch(/<button[^>]*aria-label="Clear search"/);
		expect(render({ onClear: () => {} })).toMatch(/<button[^>]*>Clear filters<\/button>/);
	});

	it("shows the detail and action when given", () => {
		const markup = render({ detail: "Newest Dec 21", action: <i>alerts</i> });
		expect(markup).toContain("Newest Dec 21");
		expect(markup).toContain("<i>alerts</i>");
	});
});

describe("Home's date filter", () => {
	it("counts 30 days as no filter, for Clear, ranking and alerts alike", () => {
		const filters = changeHomeFilters(none, { dateRange: "30d" });
		expect(filters).toBe(none);
		expect(hasActiveJobFilters(filters)).toBe(false);
		expect(resolveHomeAlert(filters, [])).toMatchObject({ status: "exact", target: { kind: "all" } });
	});

	it("returns to no filter when 30 days is chosen after a shorter range", () => {
		const filters = changeHomeFilters(changeHomeFilters(none, { dateRange: "7d" }), { dateRange: "30d" });
		expect(hasActiveJobFilters(filters)).toBe(false);
	});

	it("keeps the employer of an old ?org=…&range=30d link", () => {
		const yale = { kind: "employer", name: "Yale University", path: "at/yale-university", count: 3 } as const;
		const filters = changeHomeFilters(none, { org: "Yale University", dateRange: "30d" });
		expect(filters.org).toBe("Yale University");
		expect(resolveHomeAlert(filters, [yale])).toMatchObject({ status: "exact", target: { kind: "employer" } });
	});

	it("still treats shorter ranges as filters that alerts can't save", () => {
		for (const dateRange of ["24h", "7d"] as const) {
			const filters = changeHomeFilters(none, { dateRange });
			expect(hasActiveJobFilters(filters)).toBe(true);
			expect(resolveHomeAlert(filters, [])).toMatchObject({ unsupported: ["date range filter"] });
		}
	});

	it("reads Last 30 days, with nothing to clear, before a choice is made", () => {
		const job: Job = { job_id: "1", org: "Yale", job_title: "Analyst", location: null, job_posting_date: today, url: null, is_visa: true, keywords: null, department: null };
		const markup = renderToStaticMarkup(<HomeClient today={today} initialJobs={[job]} visaJobCount={1} companies={[]} companyCount={0} />);
		expect(markup).toMatch(/<button[^>]*aria-label="Date posted"[^>]*><span[^>]*>Last 30 days<\/span>/);
		expect(markup).not.toContain("Clear");
	});
});

interface Tab {
	send(method: "Runtime.evaluate", params: object): Promise<{
		result: { value: unknown };
		exceptionDetails?: { exception?: { description: string } };
	}>;
}

// The rest needs clicks and typing, so it runs the real component in Chrome.
const PAGE = `
	import { useCallback, useState } from "react";
	import { createRoot } from "react-dom/client";
	import { FilterBar } from "@/components/FilterBar";
	function Page() {
		const [query, setQuery] = useState("");
		const search = useCallback((next) => { window.searches.push(next); setQuery(next); }, []);
		return <FilterBar subject="jobs" searchLabel="Search jobs" searchPlaceholder="" searchQuery={query} onSearchChange={search}
			filters={<button>Location</button>} summary="" onClear={() => setQuery("")} />;
	}
	window.searches = [];
	createRoot(document.body.appendChild(document.createElement("div"))).render(<Page />);
`;

describe.skipIf(!existsSync(CHROME))("FilterBar in the browser", () => {
	let chrome: Awaited<ReturnType<typeof startChrome>>;
	let run: (expression: string) => Promise<unknown>;

	beforeAll(async () => {
		const root = fileURLToPath(new URL("../..", import.meta.url));
		const { outputFiles } = await build({
			stdin: { contents: PAGE, loader: "tsx", resolveDir: root },
			bundle: true, write: false, format: "iife", jsx: "automatic", tsconfig: `${root}/tsconfig.json`,
			define: { "process.env.NODE_ENV": '"production"' },
		});
		chrome = await startChrome();
		const tab = (await openTab(chrome.port)) as unknown as Tab;
		run = async (expression) => {
			const { result, exceptionDetails } = await tab.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
			if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
			return result.value;
		};
		await run(outputFiles[0].text);
		await vi.waitFor(async () => expect(await run("!!document.querySelector('input')")).toBe(true));
	}, 60_000);
	afterAll(() => chrome?.close());

	const click = (name: string) =>
		run(`[...document.querySelectorAll("button")].find((b) => (b.ariaLabel ?? b.textContent) === "${name}").click()`);
	const type = async (text: string) => {
		await run(`document.querySelector("input").focus()`);
		await run(`document.execCommand("insertText", false, "${text}")`);
	};
	const value = () => run(`document.querySelector("input").value`);

	it("reports whether the filters are open", async () => {
		const expanded = () => run(`document.querySelector("[aria-controls]").ariaExpanded`);
		expect(await expanded()).toBe("false");
		await click("Filters");
		await vi.waitFor(async () => expect(await expanded()).toBe("true"));
		await click("Filters");
		await vi.waitFor(async () => expect(await expanded()).toBe("false"));
	});

	it("searches once typing stops, and empties from the keyboard-usable button", async () => {
		// Let the previous test's delayed search arrive first; on a busy computer it lands after the reset.
		await new Promise((resolve) => setTimeout(resolve, 400));
		await run("window.searches.length = 0");
		await type("nur");
		await type("se");
		await vi.waitFor(async () => expect(await run("window.searches")).toEqual(["nurse"]));
		await click("Clear search");
		expect(await value()).toBe("");
		expect(await run("document.activeElement.tagName")).toBe("INPUT");
		await vi.waitFor(async () => expect(await run("window.searches")).toEqual(["nurse", ""]));
	});

	it("clears text that hasn't been searched for yet", async () => {
		await run("window.searches.length = 0");
		await type("nurse");
		await click("Clear filters");
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(await value()).toBe("");
		expect(await run("window.searches")).not.toContain("nurse");
	});
});
