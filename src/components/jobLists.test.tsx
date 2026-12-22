import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Job } from "@/lib/jobTypes";
import type { LandingPage } from "@/lib/landingPages";
import type { JobCard } from "./JobCard";
import { JobsList } from "./JobsList";
import { LandingJobs } from "./LandingJobs";

vi.mock("./JobCard", () => ({
    JobCard: ({ source, today, logoUrl, showEmployer = true, showField = true }: Parameters<typeof JobCard>[0]) => (
        <li>{JSON.stringify({ source, today, logoUrl, showEmployer, showField }).replaceAll('"', "'")}</li>
    ),
    SponsoredJobCard: () => null,
}));

const today = "2026-12-22";
const job: Job = {
    job_id: "1", org: "Yale University", job_title: "Analyst", location: null, job_posting_date: today, url: null, is_visa: true, keywords: null, department: null,
};
const cardsIn = (markup: string) =>
    [...markup.matchAll(/<ul class="([^"]*)"><li>(\{.*?\})<\/li><\/ul>/g)].map(([, list, props]) => ({
        list,
        props: JSON.parse(props.replaceAll("&#x27;", '"')),
    }));

const home = cardsIn(renderToStaticMarkup(<JobsList jobs={[job]} companies={[]} today={today} />));
const landing = (kind: LandingPage["kind"], path: string) =>
    cardsIn(renderToStaticMarkup(
        <LandingJobs page={{ kind, path, name: "Name", count: 1 }} jobs={[job]} logos={{ "Yale University": "/logos/yale.png" }} today={today} addedThisWeek={1} accent="#0A0A0A" />
    ));

describe("the lists of job cards", () => {
    it("tell each card its page and the server's date", () => {
        expect(home.map(({ props }) => props)).toEqual([{ source: "home", today, logoUrl: null, showEmployer: true, showField: true }]);
        expect(landing("state", "in/ohio").map(({ props }) => props)).toEqual([
            { source: "jobs/in/ohio", today, logoUrl: "/logos/yale.png", showEmployer: true, showField: true },
        ]);
    });

    it("are spaced alike", () => {
        expect(landing("state", "in/ohio")[0].list).toContain(home[0].list);
    });

    it("hide what the page is already about", () => {
        expect(landing("field", "research")[0].props).toMatchObject({ source: "jobs/research", showEmployer: true, showField: false });
        expect(landing("employer", "at/yale")[0].props).toMatchObject({ source: "jobs/at/yale", showEmployer: false, showField: true });
    });

    it("show a shared message when nothing matches", () => {
        const empty = renderToStaticMarkup(<JobsList jobs={[]} companies={[]} today={today} />);
        expect(empty).toContain("No jobs match");
        expect(renderToStaticMarkup(
            <LandingJobs page={{ kind: "field", path: "research", name: "Research", count: 0 }} jobs={[]} logos={{}} today={today} addedThisWeek={0} accent="#0A0A0A" />
        )).toContain(empty);
    });
});
