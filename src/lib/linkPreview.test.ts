import { describe, expect, it } from "vitest";
import { landingPreview, previewImage, sitePreview } from "./linkPreview";

const page = { kind: "employer", name: "Stanford University", path: "at/stanford-university", count: 92 } as const;
const company = { logo_url: "/logos/stanford-university.png", h1b_approvals: 676, approvals_year: "FY2024" };

describe("landingPreview", () => {
	it("shows an employer's approvals and logo", () => {
		expect(landingPreview(page, [{ company }], "#ECECEF")).toEqual({
			name: "Stanford University",
			count: "92 jobs.",
			figure: { value: "676", label: "H-1B approvals in FY2024" },
			logos: ["/logos/stanford-university.png"],
			background: "#ECECEF",
		});
	});

	it("leaves out approvals the employer doesn't have, and a missing year", () => {
		expect(landingPreview(page, [{ company: { ...company, h1b_approvals: null } }], "#ECECEF").figure).toBeUndefined();
		expect(landingPreview(page, [{ company: { ...company, approvals_year: null } }], "#ECECEF").figure?.label).toBe("H-1B approvals");
	});

	it("counts employers on field and state pages, and copes with employers we have no record of", () => {
		const preview = landingPreview({ kind: "state", name: "Ohio", path: "in/ohio", count: 1 }, [{ company: undefined }], "#ECECEF");
		expect(preview).toMatchObject({ count: "1 job.", figure: { value: "1", label: "employer" }, logos: [] });
	});

	it("shows at most six logos on a field and four on a state", () => {
		const many = Array.from({ length: 21 }, () => ({ company }));
		expect(landingPreview({ ...page, kind: "field" }, many, "#fff").logos).toHaveLength(6);
		expect(landingPreview({ ...page, kind: "state" }, many, "#fff").logos).toHaveLength(4);
	});

	it("ignores logos that aren't our own files", () => {
		expect(landingPreview(page, [{ company: { ...company, logo_url: "https://example.com/x.png" } }], "#fff").logos).toEqual([]);
	});
});

describe("sitePreview", () => {
	const companies = [company, company];

	it("leads with jobs on Home and employers on Employers", () => {
		expect(sitePreview("home", 1758, companies)).toMatchObject({ count: "1,758 jobs.", figure: { value: "2", label: "employers" } });
		expect(sitePreview("employers", 1758, companies)).toMatchObject({ count: "2 employers.", figure: { value: "1,758", label: "jobs" } });
	});

	it("shows no numbers on About", () => {
		const about = sitePreview("about", 1758, companies);
		expect(about.count).toBeUndefined();
		expect(about.figure).toBeUndefined();
	});
});

describe("previewImage", () => {
	it("changes address each day so apps fetch the new picture", () => {
		const image = previewImage("jobs/in/ohio", "Cap-exempt jobs in Ohio", new Date("2026-12-22T20:00:00Z"));
		expect(image).toEqual({ url: "/og/jobs/in/ohio?v=2026-12-22", width: 1200, height: 630, alt: "Cap-exempt jobs in Ohio. Your H-1B plan B." });
	});
});
