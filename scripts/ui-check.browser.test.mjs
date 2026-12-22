// Runs the in-page checks against a small fixture in real Chrome. Skipped where there is no Chrome.
import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHROME, collectFacts, openTab, startChrome } from "./ui-check.mjs";

const FIXTURE = `<!doctype html>
<style>
	input { display: block; box-sizing: border-box; height: 32px }
	.tall { display: flex; align-items: center; min-height: 44px }
	.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden }
</style>
<main>
	<a href="#">Back to jobs</a>
	<h1>A heading with several words</h1>
	<p>A paragraph with several words.</p>
	<div><a href="#">Beside a sibling block</a><p>More words over here.</p></div>
	<div><a href="#">Beside hidden text</a> <span class="sr-only">words nobody sees</span><span hidden>more unseen words</span></div>
	<div style="display: flex"><div><a href="#">Beside an inline block</a> <span style="display: inline-block">separate badge words</span></div></div>

	<p>Read the <a href="#">privacy notes</a> before you sign up.</p>
	<ul><li>Questions go to <a href="#">our inbox</a></li></ul>
	<p><em><a href="#">Wrapped in emphasis</a></em> is still part of this.</p>

	<label for="email">Email address</label>
	<input id="email">
	<label class="tall">Wrapping label <input type="checkbox" style="height: 16px; display: inline"></label>
</main>`;

describe.skipIf(!existsSync(CHROME))("ui:check in the browser", () => {
	let chrome;
	let controls;

	beforeAll(async () => {
		chrome = await startChrome();
		const tab = await openTab(chrome.port);
		await tab.send("Page.navigate", { url: "about:blank" });
		const { frameTree } = await tab.send("Page.getFrameTree");
		await tab.send("Page.setDocumentContent", { frameId: frameTree.frame.id, html: FIXTURE });
		const { result } = await tab.send("Runtime.evaluate", { expression: `(${collectFacts})()`, returnByValue: true });
		controls = result.value.controls;
	}, 60_000);

	afterAll(() => chrome?.close());

	const heightOf = (text) => controls.find((c) => c.name.includes(text))?.height;

	it("measures a field without the label above it", () => {
		expect(controls.find((c) => c.tag === "input" && c.height === 32)).toBeDefined();
	});

	it("counts a label that wraps its control", () => {
		expect(Math.max(...controls.filter((c) => c.tag === "input").map((c) => c.height))).toBe(44);
	});

	it.each(["Back to jobs", "Beside a sibling block", "Beside hidden text", "Beside an inline block"])(
		"measures the standalone link: %s",
		(text) => expect(heightOf(text)).toBeGreaterThan(0),
	);

	it.each(["privacy notes", "our inbox", "Wrapped in emphasis"])("exempts the link in a sentence: %s", (text) =>
		expect(heightOf(text)).toBeUndefined(),
	);
});
