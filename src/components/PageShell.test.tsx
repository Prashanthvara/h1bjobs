import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PageShell } from "./PageShell";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

/** Each link in one part of the page as [label, address, aria-current]. */
function linksIn(tag: "header" | "footer") {
	const part = renderToStaticMarkup(<PageShell>Page</PageShell>).match(new RegExp(`<${tag}.*</${tag}>`))![0];
	const nav = part.match(/<nav.*<\/nav>/)![0];
	return [...nav.matchAll(/<a([^>]*)>([^<]*)<\/a>/g)].map(([, attributes, label]) => [
		label,
		attributes.match(/href="([^"]*)"/)![1],
		attributes.match(/aria-current="([^"]*)"/)?.[1],
	]);
}

describe("PageShell", () => {
	beforeEach(() => {
		pathname = "/";
	});

	it("wraps the page in one main, between the menu and the footer", () => {
		const markup = renderToStaticMarkup(<PageShell><p>Page</p></PageShell>);
		expect(markup).toMatch(/<header.*<\/header><main[^>]*><p>Page<\/p><\/main><footer/);
	});

	it("marks only the current page in the menu", () => {
		expect(linksIn("header")).toEqual([["Jobs", "/", "page"], ["Employers", "/companies", undefined], ["About", "/about", undefined]]);
		pathname = "/companies";
		expect(linksIn("header")).toEqual([["Jobs", "/", undefined], ["Employers", "/companies", "page"], ["About", "/about", undefined]]);
		pathname = "/alerts/manage";
		expect(linksIn("header").map(([, , current]) => current)).toEqual([undefined, undefined, undefined]);
	});

	it("shows job pages as part of Jobs, without calling that link the page itself", () => {
		pathname = "/jobs/in/michigan";
		expect(linksIn("header").map(([, , current]) => current)).toEqual(["true", undefined, undefined]);
	});

	it("lists every page in the footer, so hiding About on phones loses nothing", () => {
		pathname = "/privacy";
		expect(linksIn("footer")).toEqual([
			["Jobs", "/", undefined],
			["Employers", "/companies", undefined],
			["About", "/about", undefined],
			["Privacy", "/privacy", "page"],
		]);
	});
});
