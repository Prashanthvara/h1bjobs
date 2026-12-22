import { expect, it, vi } from "vitest";
import CompaniesPage from "./page";

vi.mock("@/lib/siteData", () => ({
	fetchCompanies: async () => ({ rows: [], error: null }),
	fetchVisaJobCount: async () => ({ count: 0, error: null }),
	fetchRecentJobOrgDates: async () => ({ rows: [], error: "timeout" }),
}));

it("keeps the last good page when the job counts fail to load", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	await expect(CompaniesPage()).rejects.toThrow("timeout");
});
