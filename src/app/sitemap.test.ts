import { expect, it, vi } from "vitest";
import sitemap from "./sitemap";

vi.mock("@/lib/siteData", () => {
	const jobs = (org: string, count: number, job_posting_date: string) =>
		Array.from({ length: count }, () => ({ org, department: null, location: null, job_posting_date }));
	return {
		fetchRecentLandingJobs: async () => ({
			rows: [...jobs("Harvard", 9, "2026-12-28"), ...jobs("Emory", 10, "2026-12-20")],
			error: null,
		}),
	};
});

it("lists the pages search engines may index, dated by their newest job", async () => {
	const entries = new Map((await sitemap()).map(({ url, lastModified }) => [new URL(url).pathname, lastModified]));
	expect(entries.get("/jobs/at/emory")).toBe("2026-12-20");
	expect(entries.has("/jobs/at/harvard")).toBe(false);
	expect(entries.get("/companies")).toBe("2026-12-28");
});
