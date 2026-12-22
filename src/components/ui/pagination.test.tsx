import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { getPageLinks, Pager } from "./pagination";

const buttons = (page: number, pageCount: number) =>
    [...renderToStaticMarkup(<Pager page={page} pageCount={pageCount} onChange={() => {}} />).matchAll(/<button[^>]*>/g)].map(([tag]) => ({
        name: tag.match(/aria-label="([^"]*)"/)![1],
        current: tag.includes('aria-current="page"'),
        disabled: tag.includes("disabled=\"\""),
        tall: /class="[^"]*\bmin-h-11\b/.test(tag),
    }));

describe("Pager", () => {
    it("names every button and marks only the current page", () => {
        const all = buttons(2, 3);
        expect(all.map(({ name }) => name).sort()).toEqual(["Next page", "Page 1", "Page 2", "Page 3", "Previous page"]);
        expect(all.filter(({ current }) => current).map(({ name }) => name)).toEqual(["Page 2"]);
        expect(all.every(({ tall }) => tall)).toBe(true);
    });

    it("disables Previous on the first page and Next on the last", () => {
        const disabled = (page: number) => buttons(page, 3).filter((button) => button.disabled).map(({ name }) => name);
        expect(disabled(1)).toEqual(["Previous page"]);
        expect(disabled(2)).toEqual([]);
        expect(disabled(3)).toEqual(["Next page"]);
    });

    it("is left out when there is only one page", () => {
        expect(buttons(1, 1)).toEqual([]);
    });
});

it("links the first, last and nearby pages, with gaps", () => {
    expect(getPageLinks(1, 1)).toEqual([1]);
    expect(getPageLinks(1, 9)).toEqual([1, 2, null, 9]);
    expect(getPageLinks(5, 9)).toEqual([1, null, 4, 5, 6, null, 9]);
});
