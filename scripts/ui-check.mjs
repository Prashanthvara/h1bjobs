#!/usr/bin/env node
// Loads every page in headless Chrome at six widths and fails on layout and accessibility problems.
// Usage: npm run ui:check -- <base-url> [--shots <dir>] [--scheme light|dark]
// Exits 0 when clean, 1 on any failure, and 2 when Chrome or the site can't be reached.
// Needs Google Chrome; set CHROME_PATH if it isn't in the usual macOS place.
//
// Reads the pages from <base-url>/sitemap.xml, adding the privacy, 404 and alert pages.
// It never submits a form, and blocks the alerts API, Turnstile and Cloudflare analytics.
// Not checked: menus and popups that are closed, and contrast of text over background images.
// Screenshots (375, 768 and 1280px) are cut off at MAX_SHOT_HEIGHT.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

// What the design allows.
const TEXT_SIZES = [12, 14, 16, 18, 20, 28, 36, 48];
const TEXT_WEIGHTS = [400, 500, 600, 700, 800];
const CORNERS = [0, 8, 12]; // and full pills
const MIN_CONTROL_HEIGHT = 44;

const WIDTHS = [320, 375, 768, 1024, 1280, 1440];
const HEIGHTS = { 320: 640, 375: 812, 768: 1024, 1024: 768, 1280: 800, 1440: 900 };
const SHOT_WIDTHS = [375, 768, 1280];
const MAX_SHOT_HEIGHT = 12_000;

// Pages the sitemap leaves out, with the status each should answer with.
const EXTRA_PAGES = { "/privacy": 200, "/jobs/nope": 404, "/alerts/manage": 200, "/alerts/confirm": 200, "/alerts/unsubscribe": 200 };
export const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BLOCKED = ["*/api/alerts/*", "*challenges.cloudflare.com*", "*cloudflareinsights*"];
const TABS = 5;
const LOAD_TIMEOUT = 15_000;
const EXAMPLES_PER_RULE = 10;

const RULES = {
	load: "Page did not load as expected",
	script: "Script errors",
	overflow: "Sideways scroll",
	size: `Text sizes other than ${TEXT_SIZES.join(", ")}px`,
	weight: `Text weights other than ${TEXT_WEIGHTS.join(", ")}`,
	corner: "Corners other than 8px, 12px or full",
	contrast: "Text contrast too low",
	tap: `Controls under ${MIN_CONTROL_HEIGHT}px tall`,
	label: "Fields without a label",
	heading: "Skipped heading levels",
	title: "Missing or repeated page titles",
};

// ---- Rules (pure, so they can be tested) ----

const luminance = (rgb) => {
	const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio of two opaque [r, g, b] colours, from 1 to 21. */
export function contrastRatio(a, b) {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (light + 0.05) / (dark + 0.05);
}

/** Paints an [r, g, b, alpha] colour over an opaque [r, g, b] one. */
export const blend = ([r, g, b, alpha], under) =>
	[r, g, b].map((v, i) => Math.round(v * alpha + under[i] * (1 - alpha)));

export const minContrast = (size, weight) => (size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5);

const hex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const round = (n) => Math.round(n * 10) / 10;

/** Turns what collectFacts() saw on one view into failures: { rule, value, example }. */
export function judge(facts) {
	const failures = [];
	const add = (rule, value, example) => failures.push({ rule, value, example });

	if (facts.overflow) add("overflow", `${facts.overflow.by}px too wide`, facts.overflow.widest);

	for (const { name, size, weight, colour, layers, canvas, exempt } of facts.texts) {
		if (!TEXT_SIZES.includes(round(size))) add("size", `${round(size)}px`, name);
		if (!TEXT_WEIGHTS.includes(weight)) add("weight", String(weight), name);
		if (exempt || !layers) continue;
		const background = layers.reduceRight((under, layer) => blend(layer, under), canvas);
		const text = blend(colour, background);
		const ratio = contrastRatio(text, background);
		if (ratio < minContrast(size, weight)) {
			// Rounded down, so 4.49 never reads as a passing 4.5.
			add("contrast", `${(Math.floor(ratio * 10) / 10).toFixed(1)}:1 ${hex(text)} on ${hex(background)}`, name);
		}
	}

	for (const { name, radius, pill } of facts.corners) {
		if (!pill && !CORNERS.includes(round(radius))) add("corner", `${round(radius)}px`, name);
	}

	for (const { name, tag, height } of facts.controls) {
		// Half a pixel of slack for fractional layout.
		if (height < MIN_CONTROL_HEIGHT - 0.5) add("tap", `<${tag}> ${Math.round(height)}px tall`, name);
	}

	for (const name of facts.unlabelled) add("label", name, name);

	let previous = 0;
	for (const { level, name } of facts.headings) {
		if (level > previous + 1) add("heading", previous ? `h${previous} to h${level}` : `starts at h${level}`, name);
		previous = level;
	}

	return failures;
}

/** Titles must be present on every page and differ between pages. Takes a Map of path to title. */
export function judgeTitles(titles) {
	const pages = new Map();
	for (const [page, title] of titles) pages.set(title, [...(pages.get(title) ?? []), page]);

	const failures = [];
	for (const [title, sharing] of pages) {
		if (title && sharing.length === 1) continue;
		const value = title ? `"${title}" is repeated` : "no title";
		for (const page of sharing) failures.push({ rule: "title", value, example: title, page });
	}
	return failures;
}

// ---- What runs in the page ----

// Sent to the browser as source, so it can't use anything declared outside itself.
export function collectFacts() {
	const canvas2d = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	canvas2d.canvas.width = canvas2d.canvas.height = 1;
	const cache = new Map();
	// Any CSS colour (oklch, lab, …) as [r, g, b, alpha].
	const rgba = (css) => {
		if (!cache.has(css)) {
			canvas2d.clearRect(0, 0, 1, 1);
			canvas2d.fillStyle = css;
			canvas2d.fillRect(0, 0, 1, 1);
			const [r, g, b, a] = canvas2d.getImageData(0, 0, 1, 1).data;
			cache.set(css, [r, g, b, a / 255]);
		}
		return cache.get(css);
	};

	const nameOf = (el) => {
		const text = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || el.getAttribute("name") || "")
			.trim()
			.replace(/\s+/g, " ");
		const tag = el.tagName.toLowerCase();
		return text ? `<${tag}> "${text.slice(0, 40)}"` : `<${tag} class="${(el.getAttribute("class") ?? "").slice(0, 60)}">`;
	};
	// Hidden, or visually hidden the way sr-only does it.
	const isShown = (el) => {
		if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
		if (el.closest(".sr-only")) return false;
		const { width, height } = el.getBoundingClientRect();
		return width > 1 && height > 1;
	};
	const opacityOf = (el) => {
		let opacity = 1;
		for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
		return opacity;
	};
	// Background colours behind an element, nearest first. Null when an image is in the way.
	const layersUnder = (el) => {
		const layers = [];
		for (let node = el; node; node = node.parentElement) {
			const style = getComputedStyle(node);
			if (style.backgroundImage !== "none") return null;
			const [r, g, b, a] = rgba(style.backgroundColor);
			if (a === 0) continue;
			layers.push([r, g, b, a * opacityOf(node)]);
			if (layers.at(-1)[3] === 1) break;
		}
		return layers;
	};
	const dark = getComputedStyle(document.documentElement).colorScheme === "dark";
	const pageColour = dark ? [18, 18, 18] : [255, 255, 255];

	const textFact = (el, style, colourCss) => {
		const [r, g, b, a] = rgba(colourCss);
		return {
			name: nameOf(el),
			size: parseFloat(style.fontSize),
			weight: Number(style.fontWeight),
			colour: [r, g, b, a * opacityOf(el)],
			layers: layersUnder(el),
			canvas: pageColour,
			exempt: Boolean(el.closest(":disabled, [aria-disabled=true], [aria-hidden=true]")),
		};
	};

	const texts = [];
	const corners = [];
	for (const el of document.querySelectorAll("body *")) {
		if (el.closest("svg") || !isShown(el)) continue;
		const style = getComputedStyle(el);

		if (el.matches("input:not([type=checkbox], [type=radio], [type=range]), textarea, select")) {
			const placeholder = !el.value && el.placeholder;
			texts.push(textFact(el, style, placeholder ? getComputedStyle(el, "::placeholder").color : style.color));
		} else if (!el.matches("option") && [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())) {
			texts.push(textFact(el, style, style.color));
		}

		const bordered = ["Top", "Right", "Bottom", "Left"].some(
			(side) => parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== "none" && rgba(style[`border${side}Color`])[3] > 0,
		);
		const filled = rgba(style.backgroundColor)[3] > 0 || style.backgroundImage !== "none";
		const decorative = el.closest("[aria-hidden=true]") && !el.innerText?.trim();
		if ((bordered || filled) && !decorative) {
			const { width, height } = el.getBoundingClientRect();
			for (const corner of ["TopLeft", "TopRight", "BottomRight", "BottomLeft"]) {
				const value = style[`border${corner}Radius`].split(" ")[0];
				const radius = parseFloat(value);
				const pill = value.endsWith("%") ? radius >= 50 : radius > 0 && radius >= Math.min(width, height) / 2 - 0.5;
				corners.push({ name: nameOf(el), radius, pill });
			}
		}
	}

	// A link is part of a sentence when its own line of text has words besides it. Headings,
	// paragraphs and other blocks alongside it don't count, and nor does hidden text.
	const displayOf = (el) => getComputedStyle(el).display;
	const wordsIn = (node) => {
		if (node.nodeType === Node.TEXT_NODE) {
			let box = node.parentElement;
			while (displayOf(box) === "inline") box = box.parentElement;
			const flowing = ["block", "list-item", "table-cell", "flow-root"].includes(displayOf(box));
			return flowing ? (node.textContent.match(/\p{L}{2,}/gu)?.length ?? 0) : 0;
		}
		if (node.nodeType !== Node.ELEMENT_NODE || node.matches("a, button, .sr-only")) return 0;
		if (!node.checkVisibility({ visibilityProperty: true })) return 0;
		return [...node.childNodes].reduce((sum, child) => sum + wordsIn(child), 0);
	};
	const endsLine = (node) =>
		node.nodeType === Node.ELEMENT_NODE &&
		!node.matches(".sr-only") &&
		!["none", "contents"].includes(displayOf(node)) &&
		!displayOf(node).startsWith("inline");
	const inSentence = (link) => {
		if (displayOf(link) !== "inline") return false;
		// Climb out of inline wrappers such as <em>, then read both ways until a block.
		let start = link;
		while (displayOf(start.parentElement) === "inline") start = start.parentElement;
		let words = wordsIn(start);
		for (const direction of ["previousSibling", "nextSibling"]) {
			for (let node = start[direction]; node && !endsLine(node); node = node[direction]) words += wordsIn(node);
		}
		return words >= 2;
	};
	// Height of everything that responds to a click: the control, what's inside it,
	// a stretched ::before or ::after, and a label wrapped around it. A label placed beside
	// or above a field is a separate target, so it doesn't make the field any taller.
	const clickHeight = (control) => {
		const wrappers = [...(control.labels ?? [])].filter((label) => label.contains(control));
		const boxes = [control, ...control.querySelectorAll("*"), ...wrappers]
			.filter((el) => el === control || isShown(el))
			.flatMap((el) => [...el.getClientRects()]);
		let height = Math.max(...boxes.map((b) => b.bottom)) - Math.min(...boxes.map((b) => b.top));
		for (const pseudo of ["::before", "::after"]) {
			const style = getComputedStyle(control, pseudo);
			if (style.content !== "none" && style.position === "absolute" && style.pointerEvents !== "none") {
				height = Math.max(height, parseFloat(style.height) || 0);
			}
		}
		return height;
	};

	const controls = [];
	const unlabelled = [];
	const selector =
		"a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=combobox], [role=tab], [role=link]";
	for (const el of document.querySelectorAll(selector)) {
		if (!isShown(el) || el.closest("[inert]") || (el.tabIndex < 0 && el.closest("[aria-hidden=true]"))) continue;
		if (el.matches("a") && inSentence(el)) continue;
		controls.push({ name: nameOf(el), tag: el.tagName.toLowerCase(), height: clickHeight(el) });

		if (el.matches("input:not([type=button], [type=submit], [type=reset], [type=image]), select, textarea, [role=combobox]")) {
			const labelledBy = (el.getAttribute("aria-labelledby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "");
			const names = [el.getAttribute("aria-label"), el.title, ...labelledBy, ...[...(el.labels ?? [])].map((l) => l.textContent)];
			// A combobox that is a button is named by the text on it.
			if (el.matches("button")) names.push(el.textContent);
			if (!names.some((n) => n?.trim())) unlabelled.push(nameOf(el));
		}
	}

	// sr-only headings count: screen readers use them to outline the page.
	const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")]
		.filter((h) => h.checkVisibility({ visibilityProperty: true }) && !h.closest("[aria-hidden=true]"))
		.map((h) => ({ level: Number(h.tagName[1]), name: nameOf(h) }));

	const { scrollWidth, clientWidth } = document.documentElement;
	let overflow = null;
	if (scrollWidth > clientWidth) {
		let widest = document.body;
		let right = 0;
		const range = document.createRange();
		for (const el of document.querySelectorAll("body *")) {
			if (!isShown(el)) continue;
			// Text too long for its box spills past it, so measure the contents as well.
			range.selectNodeContents(el);
			const edge = Math.max(el.getBoundingClientRect().right, range.getBoundingClientRect().right);
			// The deepest element wins a tie, as it is usually the cause.
			if (edge > right + 0.5 || (edge >= right - 0.5 && widest.contains(el))) [widest, right] = [el, Math.max(edge, right)];
		}
		overflow = { by: scrollWidth - clientWidth, widest: nameOf(widest) };
	}

	return { texts, corners, controls, unlabelled, headings, overflow, title: document.title.trim() };
}

// ---- Chrome ----

class Unreachable extends Error {}

/** Starts headless Chrome with a throwaway profile. close() stops it and deletes the profile. */
export async function startChrome() {
	if (!existsSync(CHROME)) throw new Unreachable(`Chrome not found at ${CHROME}. Set CHROME_PATH to its location.`);

	const profile = mkdtempSync(path.join(tmpdir(), "ui-check-"));
	// Port 0 lets Chrome pick a free one, so it never meets a browser already running.
	const chrome = spawn(
		CHROME,
		["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
		{ stdio: "ignore" },
	);
	const exited = new Promise((resolve) => chrome.once("exit", resolve).once("error", resolve));
	const close = async () => {
		if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill();
		await Promise.race([exited, sleep(5000, undefined, { ref: false })]);
		rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
	};

	const portFile = path.join(profile, "DevToolsActivePort");
	for (let attempt = 0; attempt < 80; attempt++) {
		const port = existsSync(portFile) && readFileSync(portFile, "utf8").split("\n")[0];
		if (port) return { port, close };
		await sleep(250);
	}
	await close();
	throw new Unreachable(`Chrome at ${CHROME} did not start.`);
}

/** Opens a tab and returns send(method, params) plus a hook for its events. */
export async function openTab(port) {
	const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
	const socket = new WebSocket(target.webSocketDebuggerUrl);
	await new Promise((resolve, reject) => {
		socket.onopen = resolve;
		socket.onerror = () => reject(new Unreachable("Lost the connection to Chrome."));
	});

	const pending = new Map();
	let lastId = 0;
	const tab = { onEvent: () => {} };
	socket.onmessage = ({ data }) => {
		const message = JSON.parse(data);
		if (!message.id) return tab.onEvent(message);
		const { resolve, reject } = pending.get(message.id);
		pending.delete(message.id);
		if (message.error) reject(new Error(message.error.message));
		else resolve(message.result);
	};
	socket.onclose = () => {
		for (const { reject } of pending.values()) reject(new Unreachable("Lost the connection to Chrome."));
	};
	tab.send = (method, params = {}) =>
		new Promise((resolve, reject) => {
			if (socket.readyState !== WebSocket.OPEN) return reject(new Unreachable("Lost the connection to Chrome."));
			const id = ++lastId;
			const timer = setTimeout(() => reject(new Unreachable(`Chrome did not answer ${method}.`)), 60_000);
			const settle = (done) => (value) => {
				clearTimeout(timer);
				done(value);
			};
			pending.set(id, { resolve: settle(resolve), reject: settle(reject) });
			socket.send(JSON.stringify({ id, method, params }));
		});
	return tab;
}

const isBlocked = (url) => BLOCKED.some((pattern) => url.includes(pattern.replaceAll("*", "")));

/** Loads one page once, then resizes it through every width. */
export async function checkPage(tab, { base, page, status, shots, loadTimeout = LOAD_TIMEOUT }) {
	const url = base + page;
	const origin = new URL(base).origin;
	const errors = new Set();
	let loaded;
	let gotStatus;
	const load = new Promise((resolve) => (loaded = resolve));

	tab.onEvent = ({ method, params }) => {
		if (method === "Page.loadEventFired") loaded();
		if (method === "Network.responseReceived" && params.type === "Document") gotStatus ??= params.response.status;
		if (method === "Runtime.exceptionThrown") {
			const { exception, text } = params.exceptionDetails;
			errors.add((exception?.description ?? text).split("\n")[0]);
		}
		if (method === "Runtime.consoleAPICalled" && params.type === "error") {
			errors.add(params.args.map((a) => a.value ?? a.description ?? "").join(" ").split("\n")[0]);
		}
		if (method === "Log.entryAdded" && params.entry.level === "error") {
			const { text, url: source = "", source: kind } = params.entry;
			// Other sites' files and our own blocks aren't script errors, nor is the 404 we asked for.
			const expected404 = status === 404 && source === url;
			if (isBlocked(source) || expected404 || (kind === "network" && !source.startsWith(origin))) return;
			errors.add(`${text} ${source.replace(origin, "")}`.trim());
		}
	};

	const resize = (width) =>
		tab.send("Emulation.setDeviceMetricsOverride", { width, height: HEIGHTS[width], deviceScaleFactor: 1, mobile: false });

	await resize(WIDTHS.at(-1));
	const { errorText } = await tab.send("Page.navigate", { url });
	// A 404 with no body is reported as an error here, and is still a page to check.
	if (errorText && errorText !== "net::ERR_HTTP_RESPONSE_CODE_FAILURE") throw new Unreachable(`Could not load ${url}: ${errorText}`);
	const hasLoaded = await Promise.race([load.then(() => true), sleep(loadTimeout, false, { ref: false })]);
	// Fonts are never "ready" on a page that hasn't loaded.
	if (hasLoaded) await tab.send("Runtime.evaluate", { expression: "document.fonts.ready", awaitPromise: true });
	await sleep(500); // for hydration and first effects

	const views = [];
	let title = "";
	for (const width of WIDTHS) {
		await resize(width);
		await sleep(200);
		const { result, exceptionDetails } = await tab.send("Runtime.evaluate", { expression: `(${collectFacts})()`, returnByValue: true });
		if (exceptionDetails) throw new Error(`Checking ${page} failed: ${exceptionDetails.exception?.description}`);
		title = result.value.title;
		views.push({ width, failures: judge(result.value) });

		if (shots && SHOT_WIDTHS.includes(width)) {
			const { cssContentSize } = await tab.send("Page.getLayoutMetrics");
			const clip = { x: 0, y: 0, width, height: Math.min(cssContentSize.height, MAX_SHOT_HEIGHT), scale: 1 };
			const { data } = await tab.send("Page.captureScreenshot", { format: "jpeg", quality: 60, captureBeyondViewport: true, clip });
			const name = page === "/" ? "home" : page.slice(1).replace(/[^a-z0-9-]+/gi, "_");
			writeFileSync(path.join(shots, `${name}-${width}.jpg`), Buffer.from(data, "base64"));
		}
	}

	// Errors and the status belong to the load, so they apply at every width.
	for (const view of views) {
		for (const error of errors) view.failures.push({ rule: "script", value: error.slice(0, 160), example: "" });
		if (!hasLoaded) view.failures.push({ rule: "load", value: `No load event within ${loadTimeout / 1000} seconds`, example: "" });
		if (gotStatus !== status) view.failures.push({ rule: "load", value: `HTTP ${gotStatus} instead of ${status}`, example: "" });
	}
	return { title, views };
}

// ---- Report ----

/** Groups failures by rule and value, so one mistake repeated everywhere reads as one line. */
function report(failures) {
	const lines = [];
	for (const [rule, heading] of Object.entries(RULES)) {
		const groups = new Map();
		for (const failure of failures.filter((f) => f.rule === rule)) {
			const group = groups.get(failure.value) ?? { count: 0, pages: new Set(), widths: new Set(), first: failure };
			group.count++;
			group.pages.add(failure.page);
			if (failure.width) group.widths.add(failure.width);
			groups.set(failure.value, group);
		}
		if (!groups.size) continue;

		lines.push("", `${heading} (${groups.size})`);
		const sorted = [...groups].sort((a, b) => b[1].pages.size - a[1].pages.size || b[1].count - a[1].count);
		for (const [value, { count, pages, widths, first }] of sorted.slice(0, EXAMPLES_PER_RULE)) {
			const where = [...pages].slice(0, 3).join(" ") + (pages.size > 3 ? ` +${pages.size - 3} more` : "");
			const at = widths.size === WIDTHS.length ? "all widths" : widths.size ? `${[...widths].sort((a, b) => a - b).join("/")}px` : "";
			lines.push(`  ${value}: ${count}x on ${pages.size} page(s), ${at || "any width"} [${where}]`);
			if (first.example) lines.push(`      e.g. ${first.example} on ${first.page}`);
		}
		if (sorted.length > EXAMPLES_PER_RULE) lines.push(`  … and ${sorted.length - EXAMPLES_PER_RULE} more`);
	}
	return lines.join("\n");
}

// ---- Run ----

async function sitePages(base) {
	let xml;
	try {
		const response = await fetch(`${base}/sitemap.xml`, { signal: AbortSignal.timeout(30_000) });
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		xml = await response.text();
	} catch (error) {
		throw new Unreachable(`Could not read ${base}/sitemap.xml: ${error.cause?.code ?? error.message}`);
	}
	// The sitemap names the production domain, so only the paths are used.
	const paths = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(([, loc]) => new URL(loc.replaceAll("&amp;", "&")).pathname);
	if (!paths.length) throw new Unreachable(`${base}/sitemap.xml lists no pages.`);
	return new Map([...paths.map((p) => [p, 200]), ...Object.entries(EXTRA_PAGES)]);
}

function readArguments() {
	const usage = "Usage: npm run ui:check -- <base-url> [--shots <dir>] [--scheme light|dark]";
	try {
		const { values, positionals } = parseArgs({
			allowPositionals: true,
			options: { shots: { type: "string" }, scheme: { type: "string", default: "light" } },
		});
		if (positionals.length !== 1 || !["light", "dark"].includes(values.scheme)) throw new Error("wrong arguments");
		return { base: new URL(positionals[0]).href.replace(/\/+$/, ""), ...values };
	} catch {
		throw new Unreachable(usage);
	}
}

async function main() {
	const started = Date.now();
	const { base, shots, scheme } = readArguments();
	const pages = await sitePages(base);
	if (shots) mkdirSync(shots, { recursive: true });

	const chrome = await startChrome();
	const stop = () => chrome.close().finally(() => process.exit(2));
	process.once("SIGINT", stop).once("SIGTERM", stop);

	const failures = [];
	const titles = new Map();
	try {
		const queue = [...pages];
		const worker = async () => {
			const tab = await openTab(chrome.port);
			for (const domain of ["Page", "Runtime", "Network", "Log"]) await tab.send(`${domain}.enable`);
			await tab.send("Network.setBlockedURLs", { urls: BLOCKED });
			await tab.send("Emulation.setFocusEmulationEnabled", { enabled: true });
			await tab.send("Emulation.setEmulatedMedia", {
				features: [
					{ name: "prefers-color-scheme", value: scheme },
					{ name: "prefers-reduced-motion", value: "reduce" },
				],
			});
			for (let next = queue.shift(); next; next = queue.shift()) {
				const [page, status] = next;
				const { title, views } = await checkPage(tab, { base, page, status, shots });
				titles.set(page, title);
				for (const view of views) {
					for (const failure of view.failures) failures.push({ ...failure, page, width: view.width });
				}
			}
		};
		await Promise.all(Array.from({ length: TABS }, worker));
	} finally {
		await chrome.close();
	}
	failures.push(...judgeTitles(titles));

	const took = Math.round((Date.now() - started) / 1000);
	console.log(`Checked ${pages.size} pages at ${WIDTHS.join(", ")}px (${scheme} scheme) on ${base} in ${took}s.`);
	if (shots) console.log(`Screenshots are in ${shots}`);
	if (!failures.length) return console.log("No problems found.");
	console.log(report(failures));
	process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch((error) => {
		console.error(error instanceof Unreachable ? `ui-check: ${error.message}` : error);
		// Not process.exit(), which would cut off other tabs' cleanup.
		process.exitCode = 2;
		setTimeout(() => process.exit(), 1000).unref();
	});
}
