import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Job } from "@/lib/jobTypes";
import { SPONSORED_JOBS } from "@/lib/sponsoredJobs";
import { trackApply } from "@/lib/trackApply";
import { JobCard, SponsoredJobCard } from "./JobCard";

vi.mock("@/lib/trackApply", () => ({ trackApply: vi.fn() }));
beforeEach(() => vi.mocked(trackApply).mockClear());

const TODAY = "2026-12-22";
const JOB: Job = {
    job_id: "1",
    org: "Yale University",
    job_title: "Research Scientist",
    location: ["New Haven, CT", "Boston, MA", "Remote"],
    job_posting_date: "2026-12-21",
    url: "https://example.org/job/1",
    is_visa: true,
    keywords: ["Python", "SQL", "Genomics", "R", "Statistics"],
    department: ["Research", "Education"],
};
const EMPTY: Job = {
    job_id: "2", org: null, job_title: null, location: null, job_posting_date: null, url: null, is_visa: null, keywords: null, department: null,
};

type CardProps = Parameters<typeof JobCard>[0];
const card = (job: Partial<Job> = {}, props: Partial<CardProps> = {}) => (
    <JobCard job={{ ...JOB, ...job }} logoUrl="/logos/yale.png" today={TODAY} source="home" {...props} />
);
const render = (...args: Parameters<typeof card>) => renderToStaticMarkup(card(...args));
const textOf = (markup: string) => markup.replace(/<[^>]+>/g, "");

/** Every HTML element a component without hooks renders, with its event handlers. */
function elementsIn(node: ReactNode): ReactElement<Record<string, unknown>>[] {
    if (Array.isArray(node)) return node.flatMap(elementsIn);
    if (!isValidElement<Record<string, unknown>>(node)) return [];
    if (typeof node.type === "function") return elementsIn((node.type as (props: unknown) => ReactNode)(node.props));
    return [node, ...elementsIn(node.props.children as ReactNode)];
}
const linkIn = (node: ReactNode) => elementsIn(node).find(({ type }) => type === "a")!;

describe("JobCard", () => {
    it("shows everything in order, in a list item with an h3", () => {
        const markup = render();
        expect(markup).toMatch(/^<li .*<\/li>$/);
        expect(markup).toMatch(/<h3[^>]*>Research Scientist<\/h3>/);
        const parts = ["Research Scientist", "New", "Yale University", "New Haven, CT +2 more", "Dec\u00a021", "Education", "Python, SQL", "Apply"];
        const positions = parts.map((part) => textOf(markup).indexOf(part));
        expect(positions).not.toContain(-1);
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
    });

    it("always shows up to four skills, as plain text", () => {
        const skills = render().match(/<p class="([^"]*)">Python, SQL, Genomics, R<\/p>/);
        expect(skills).not.toBeNull();
        expect(skills![1].split(" ")).not.toContain("hidden");
        expect(render({ keywords: "Python, SQL" })).toContain(">Python, SQL</p>");
    });

    it("says New only for jobs posted today or yesterday", () => {
        const isNew = (job_posting_date: string | null) => render({ job_posting_date }).includes(">New</span>");
        expect(["2026-12-22", "2026-12-21"].map(isNew)).toEqual([true, true]);
        expect(["2026-12-20", "2026-12-23", null].map(isNew)).toEqual([false, false, false]);
    });

    it("shows a tag for each field, unless told not to", () => {
        for (const field of ["Research", "Education"]) {
            expect(render()).toContain(`>${field}</span>`);
            expect(render({}, { showField: false })).not.toContain(`>${field}</span>`);
        }
    });

    it("leaves out the employer's name and logo when told to", () => {
        const markup = render({}, { showEmployer: false });
        expect(markup).not.toContain("<img");
        expect(textOf(markup)).not.toContain("Yale");
        expect(textOf(markup)).toContain("New Haven, CT +2 more · Dec\u00a021");
    });

    it("links Apply to the job, in a new tab, with a name of its own", () => {
        const markup = render();
        expect(markup).toContain('aria-label="Apply: Research Scientist at Yale University"');
        expect(markup).toContain('href="https://example.org/job/1" target="_blank" rel="noopener noreferrer"');
        expect(markup).not.toContain("<button");
    });

    it("disables Apply when there is no link, or an unsafe one", () => {
        for (const url of [null, "", "javascript:alert(1)"]) {
            const markup = render({ url });
            expect(markup).not.toContain("<a ");
            expect(markup).toMatch(/<button[^>]* disabled=""[^>]*>Apply<\/button>/);
            expect(markup).toMatch(/<button[^>]* aria-label="Apply: Research Scientist at Yale University"/);
        }
    });

    it("sends the source to trackApply unchanged", () => {
        for (const source of ["home", "jobs/at/yale-university"]) {
            (linkIn(card({}, { source })).props.onClick as () => void)();
            expect(trackApply).toHaveBeenLastCalledWith(source);
        }
        expect(trackApply).toHaveBeenCalledTimes(2);
    });

    it("shows the employer's first letter when there is no logo", () => {
        const markup = render({ org: "mayo Clinic" }, { logoUrl: null });
        expect(markup).not.toContain("<img");
        expect(markup).toContain(">M</span>");
    });

    it("loads logos late, as plain local files", () => {
        expect(render()).toMatch(/<img src="\/logos\/yale\.png" alt="" [^>]*loading="lazy"/);
    });

    it("says what is missing, without stray dots or empty lines", () => {
        const markup = render(EMPTY, { logoUrl: null });
        expect(textOf(markup)).toBe("?Job title not listedEmployer not listedApply");
        expect(markup).not.toMatch(/<(p|div)[^>]*><\/\1>/);
        expect(textOf(render(EMPTY, { showEmployer: false }))).toBe("Job title not listedApply");
    });
});

describe("SponsoredJobCard", () => {
    const [job] = SPONSORED_JOBS;
    const markup = renderToStaticMarkup(<SponsoredJobCard job={job} />);

    it("keeps its label, pay and link", () => {
        expect(markup).toContain(">Sponsored</span>");
        expect(markup).toContain(`>${job.pay}</span>`);
        expect(markup).toContain(`href="${job.url.replaceAll("&", "&amp;")}"`);
        for (const tag of job.tags) expect(markup).toContain(tag);
    });

    it("is laid out like any other card, and its clicks aren't counted", () => {
        const classOf = (html: string, tag: string) => html.match(new RegExp(`<${tag} [^>]*class="([^"]*)"`))![1];
        for (const tag of ["h3", "a", "img"]) expect(classOf(markup, tag)).toBe(classOf(render(), tag));
        expect(linkIn(<SponsoredJobCard job={job} />).props.onClick).toBeUndefined();
    });
});
