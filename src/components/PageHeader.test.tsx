import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageHeader } from "./PageHeader";

const textOf = (markup: string) => markup.replace(/<[^>]+>/g, "");
/** The words inside elements that can't wrap. */
const unbroken = (markup: string) =>
	[...markup.matchAll(/<span class="whitespace-nowrap">([^<]*)<\/span>/g)].map(([, text]) => text);

describe("PageHeader", () => {
	it("has one h1, whatever else is shown", () => {
		const markup = renderToStaticMarkup(
			<PageHeader title="Cap-exempt jobs at Yale University" intro="No lottery." breadcrumb="Yale University" logo="/logos/yale.png" tint="#ECECEF">
				<p>136 jobs</p>
			</PageHeader>
		);
		expect(markup.match(/<h1/g)).toHaveLength(1);
		expect(markup.match(/<h[2-6]/g)).toBeNull();
		expect(markup).toContain("background-color:#ECECEF");
		expect(markup).toContain("136 jobs");
	});

	it("never splits Cap-exempt or H-1B, and leaves the words as they were", () => {
		const title = "Cap-exempt jobs in Michigan";
		const intro = "Employers with cap-exempt status can file an H-1B, or many H-1Bs, at any time.";
		const markup = renderToStaticMarkup(<PageHeader title={title} intro={intro} />);
		expect(unbroken(markup)).toEqual(["Cap-exempt", "cap-exempt", "H-1B", "H-1Bs"]);
		expect(textOf(markup)).toBe(title + intro);
	});

	it("puts the breadcrumb on one line that wraps as text", () => {
		const name = "Cincinnati Children's Hospital Medical Center";
		const nav = renderToStaticMarkup(<PageHeader title="Jobs" breadcrumb={name} />).match(/<nav.*<\/nav>/)![0];
		expect(textOf(nav).replace("&#x27;", "'")).toBe(`All jobs / ${name}`);
		// Flex or grid would turn each part into a column of its own.
		expect(nav).not.toMatch(/class="[^"]*\b(flex|grid)\b/);
		expect(nav).toContain('<span aria-current="page">');
	});

	it("leaves out what it isn't given", () => {
		expect(renderToStaticMarkup(<PageHeader title="Privacy" />)).not.toMatch(/<(nav|img|p)\b/);
	});
});
