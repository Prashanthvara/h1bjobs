import { afterEach, expect, test, vi } from "vitest";
import { fetchNewJobs, newestFirstSeen } from "@/lib/alerts/jobs";
import type { AlertsConfig } from "@/lib/alerts/config";

const cfg: AlertsConfig = {
	supabaseUrl: "https://db.example.com", anonKey: "anon", serviceKey: "service",
	tokenSecret: "secret", turnstileSecret: "secret", siteUrl: "https://example.com",
	sendingEnabled: false, founderEmail: null, replyTo: null,
};
const since = "2026-12-14T11:00:00.000Z";
const until = "2026-12-17T11:00:00.000Z";

afterEach(() => {
	vi.unstubAllGlobals();
});

test("pages through visa jobs in the first-seen window using the anon key", async () => {
	const page = Array.from({ length: 1000 }, (_, i) => ({ job_id: String(i) }));
	const last = { job_id: "last" };
	const request = vi.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(page))
		.mockResolvedValueOnce(Response.json([last]));
	vi.stubGlobal("fetch", request);
	expect(await fetchNewJobs(cfg, since, until)).toEqual([...page, last]);
	expect(request).toHaveBeenCalledTimes(2);
	for (const [index, args] of request.mock.calls.entries()) {
		const req = new Request(...args);
		expect(req.headers.get("apikey")).toBe(cfg.anonKey);
		const url = new URL(req.url);
		expect(url.pathname).toBe("/rest/v1/job");
		const params = url.searchParams;
		expect(params.get("select")).toBe("job_id,org,job_title,location,department,url,first_seen_at");
		expect(params.get("is_visa")).toBe("eq.true");
		expect(params.getAll("first_seen_at")).toEqual(["gt." + since, "lte." + until]);
		expect(params.get("order")).toBe("first_seen_at.desc,job_id.desc");
		expect(params.get("offset")).toBe(String(index * 1000));
		expect(params.get("limit")).toBe("1000");
	}
});

test("a failed page rejects the whole job fetch", async () => {
	vi.stubGlobal("fetch", async () => Response.json({ message: "bad query" }, { status: 400 }));
	await expect(fetchNewJobs(cfg, since, until)).rejects.toThrow("bad query");
});

test("the watchdog reads the newest visa timestamp with nulls last or returns null", async () => {
	const request = vi.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json([{ first_seen_at: until }]))
		.mockResolvedValueOnce(Response.json([]));
	vi.stubGlobal("fetch", request);
	expect(await newestFirstSeen(cfg)).toBe(until);
	const params = new URL(new Request(...request.mock.calls[0]).url).searchParams;
	expect(params.get("is_visa")).toBe("eq.true");
	expect(params.get("order")).toBe("first_seen_at.desc.nullslast");
	expect(params.get("limit")).toBe("1");
	expect(await newestFirstSeen(cfg)).toBeNull();
});
