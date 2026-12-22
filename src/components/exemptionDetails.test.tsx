import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Company } from "@/lib/companyTypes";
import { CompanyJobCount } from "./CompanyJobCount";
import { CompanyDetails, CompanyList } from "./CompanyList";
import { SponsorshipRecord, WhosHiring } from "./LandingSidebar";

const company = (exemptiondetails: string | null): Company => ({
    id: "1", name: "Yale", location: "New Haven, CT", h1b_approvals: 5, approvals_year: "FY2024", website: "", careers_url: "https://yale.edu",
    linkedin_url: "", x_url: "", instagram_url: "", logo_url: "", exemptiondetails, tags: "Education", jobtitles: "Analyst", department: "Research", source: "",
});
const textOf = (markup: string) => markup.replaceAll(/<[^>]*>/g, "").replaceAll("&#x27;", "'");

describe.each([
    ["sidebar", SponsorshipRecord, "Why it's cap-exempt"],
    ["expanded employer card", CompanyDetails, "Why This Employer is H-1B Cap-Exempt"],
])("the %s", (_, Section, heading) => {
    it("explains the exemption without splitting its terms", () => {
        const markup = renderToStaticMarkup(<Section company={company("A cap-exempt university.")} />);
        expect(textOf(markup)).toContain(heading);
        expect(textOf(markup)).toContain("A cap-exempt university.");
        expect(markup).toContain('<span class="whitespace-nowrap">cap-exempt</span> university.');
    });

    it.each([null, "", " "])("leaves the block out when the text is %j", (text) => {
        const markup = textOf(renderToStaticMarkup(<Section company={company(text)} />));
        expect(markup).not.toContain(heading);
        expect(markup).toContain("Analyst");
    });
});

describe("the employer list", () => {
    it("says so when nothing matches", () => {
        expect(renderToStaticMarkup(<CompanyList companies={[]} jobCounts={{}} />)).toContain("No employers match");
    });

    it("has one closed, 44px tall Read More button per employer", () => {
        const markup = renderToStaticMarkup(<CompanyList companies={[company(null)]} jobCounts={{}} />);
        const triggers = markup.match(/<button[^>]*aria-expanded="false"[^>]*>/g)!;
        expect(triggers).toHaveLength(1);
        expect(triggers[0]).toMatch(/\bmin-h-11\b/);
        // Its own heading would sit in the outline beside the employer's name.
        expect(textOf(markup.match(/<h\d.*?<\/h\d>/g)!.join(""))).toBe("YaleYale");
    });
});

describe("an employer card's approvals", () => {
    const approvalsOn = (h1b_approvals: number) => {
        const markup = renderToStaticMarkup(<CompanyList companies={[{ ...company(null), h1b_approvals, approvals_year: "2025" }]} jobCounts={{}} />);
        return [...textOf(markup).matchAll(/[\d,]+ (?:H-1B )?[Aa]pprovals? \(\d+\)/g)].map(([found]) => found);
    };

    it("reads the same on phones and desktop", () => {
        expect(approvalsOn(1234)).toEqual(["1,234 H-1B approvals (2025)", "1,234 H-1B approvals (2025)"]);
        expect(approvalsOn(1)).toEqual(["1 H-1B approval (2025)", "1 H-1B approval (2025)"]);
        expect(approvalsOn(0)).toEqual(["0 H-1B approvals (2025)", "0 H-1B approvals (2025)"]);
    });
});

describe("an employer without figures", () => {
    const cardFor = (missing: Partial<Company>) =>
        textOf(renderToStaticMarkup(<CompanyList companies={[{ ...company(null), ...missing }]} jobCounts={{}} />));
    const rowFor = (missing: Partial<Company>) => {
        const employer = { name: "Yale", path: "at/yale", count: 3, company: { ...company(null), ...missing } };
        return textOf(renderToStaticMarkup(<WhosHiring employers={[employer]} jobLabel="Jobs" accent="#0A0A0A" />));
    };

    it("has no approvals label", () => {
        const missing = { h1b_approvals: null, approvals_year: null };
        for (const text of [cardFor(missing), rowFor(missing)]) {
            expect(text).toContain("Yale");
            expect(text).not.toMatch(/approval|null/i);
        }
    });

    it("keeps the approvals, even 0, when only the year is missing", () => {
        const missing = { h1b_approvals: 0, approvals_year: null };
        for (const text of [cardFor(missing), rowFor(missing)]) {
            expect(text).toContain("0 H-1B approvals");
            expect(text).not.toMatch(/null|\(\)|reported year/);
        }
    });

    it("has no list of roles", () => {
        const details = textOf(renderToStaticMarkup(<CompanyDetails company={{ ...company(null), jobtitles: null }} />));
        expect(details).not.toContain("Common Job Roles Sponsored");
        expect(details).toContain("Fields Actively Hiring:Research");
    });
});

it("doesn't load every employer's page while the list scrolls", () => {
    const link = CompanyJobCount({ count: { org: "Yale", path: "at/yale", open: 3, recent: 1 } });
    expect(link.props).toMatchObject({ href: "/jobs/at/yale", prefetch: false });
});
