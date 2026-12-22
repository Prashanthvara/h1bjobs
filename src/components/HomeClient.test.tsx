import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CHROME, openTab, startChrome } from "../../scripts/ui-check.mjs";

interface Tab {
	send(method: string, params: object): Promise<{
		result: { value: unknown };
		exceptionDetails?: { exception?: { description: string } };
	}>;
}

// Filters and page changes need effects and focus, so this runs the real lists in Chrome.
// Yale has 60 jobs, 2 from today. Duke has 1, from today.
const PAGE = `
	import { createRoot } from "react-dom/client";
	import { flushSync } from "react-dom";
	import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
	import { HomeClient } from "@/components/HomeClient";
	import { LandingJobs } from "@/components/LandingJobs";
	const today = "2026-12-22";
	const job = (id, org, date) => ({
		job_id: String(id), org, job_title: "Analyst", location: null, job_posting_date: date, url: null, is_visa: true, keywords: null, department: null,
	});
	const jobs = [job("d", "Duke", today), ...Array.from({ length: 60 }, (_, i) => job(i, "Yale", i < 2 ? today : "2026-12-10"))];
	const pages = {
		home: () => <HomeClient today={today} initialJobs={jobs} visaJobCount={61} companies={[]} companyCount={2} />,
		landing: () => <LandingJobs page={{ kind: "state", path: "in/ohio", name: "Ohio", count: 61 }} jobs={jobs} logos={{}} today={today} addedThisWeek={3} accent="#0A0A0A" />,
	};
	let root;
	window.show = (name, query) => {
		root?.unmount();
		root = createRoot(document.body.appendChild(document.createElement("div")));
		flushSync(() => root.render(<SearchParamsContext.Provider value={new URLSearchParams(query)}>{pages[name]()}</SearchParamsContext.Provider>));
	};
`;

describe.skipIf(!existsSync(CHROME))("the job lists in the browser", () => {
	let chrome: Awaited<ReturnType<typeof startChrome>>;
	let run: (expression: string) => Promise<unknown>;

	beforeAll(async () => {
		const root = fileURLToPath(new URL("../..", import.meta.url));
		const { outputFiles } = await build({
			stdin: { contents: PAGE, loader: "tsx", resolveDir: root },
			bundle: true, write: false, format: "iife", jsx: "automatic", tsconfig: `${root}/tsconfig.json`,
			define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
		});
		chrome = await startChrome();
		const tab = (await openTab(chrome.port)) as unknown as Tab;
		await tab.send("Emulation.setFocusEmulationEnabled", { enabled: true });
		run = async (expression) => {
			const { result, exceptionDetails } = await tab.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
			if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
			return result.value;
		};
		await run(outputFiles[0].text);
	}, 60_000);
	afterAll(() => chrome?.close());

	const summary = () => run(`document.querySelector("[aria-live]").textContent`);
	const bar = () => run(`document.querySelector("[aria-live]").parentElement.textContent`);

	it("says how many jobs were added while nothing is filtered", async () => {
		await run(`show("home", "")`);
		expect(await summary()).toBe("3 added yesterday");
		expect(await bar()).toContain("Updated");
	});

	it("says how many jobs match once an employer is chosen", async () => {
		await run(`show("home", "org=Yale&range=30d")`);
		await vi.waitFor(async () => expect(await summary()).toBe("60 jobs match"));
		expect(await bar()).not.toContain("Updated");
		await run(`show("home", "org=Duke")`);
		await vi.waitFor(async () => expect(await summary()).toBe("1 job matches"));
	});

	it("says how many jobs match a search, even none", async () => {
		await run(`show("home", "")`);
		await run(`document.querySelector("input").focus()`);
		await run(`document.execCommand("insertText", false, "nobody")`);
		await vi.waitFor(async () => expect(await summary()).toBe("0 jobs match"));
	});

	it.each(["home", "landing"])("moves focus to the list's heading on every page change: %s", async (name) => {
		await run(`show("${name}", "")`);
		await run(`window.nextButton = () => document.querySelector('[aria-label="Next page"]')`);
		for (const page of ["2", "3"]) {
			await run(`nextButton().focus(); nextButton().click()`);
			await vi.waitFor(async () => expect(await run(`document.querySelector('[aria-current="page"][aria-label^="Page"]').textContent`)).toBe(page));
			expect(await run("document.activeElement.id")).toBe("jobs-heading");
		}
		expect(await run("nextButton().disabled")).toBe(true);
		expect(await run("document.activeElement.className")).toContain("outline-none");
	});
});
