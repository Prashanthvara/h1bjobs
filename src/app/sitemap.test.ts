import { expect, it, vi } from "vitest";
import sitemap from "./sitemap";

vi.mock("@/lib/siteData", () => {
	const jobs = (org: string, department: string, count: number, job_posting_date: string) =>
		Array.from({ length: count }, () => ({ org, department: [department], location: null, job_posting_date }));
	return {
		fetchRecentLandingJobs: async () => ({
			rows: [...jobs("Harvard", "Finance", 9, "2026-12-28"), ...jobs("Emory", "Research", 10, "2026-12-20")],
			error: null,
		}),
	};
});

it("lists the pages search engines may index, dated by their newest job", async () => {
	const entries = new Map((await sitemap()).map(({ url, lastModified }) => [new URL(url).pathname, lastModified]));
	expect(entries.get("/jobs/research")).toBe("2026-12-20");
	expect(entries.has("/jobs/finance")).toBe(false);
	expect(entries.get("/jobs/at/harvard")).toBe("2026-12-28");
	expect(entries.get("/companies")).toBe("2026-12-28");
});
