import { afterEach, expect, test, vi } from "vitest";
import { fetchNewJobs, newestFirstSeen } from "@/lib/alerts/jobs";
import type { AlertsConfig } from "@/lib/alerts/config";

const cfg: AlertsConfig = {
	pilot: false, supabaseUrl: "https://db.example.com", anonKey: "anon", serviceKey: "service",
	tokenSecret: "secret", turnstileSecret: "secret", siteUrl: "https://example.com",
	sendingEnabled: false, founderEmail: null, replyTo: null,
};
const since = "2026-12-14T11:00:00.000Z";
const until = "2026-12-17T11:00:00.000Z";

afterEach(() => {
	vi.unstubAllGlobals();
});

test("pages through visa jobs in the first-seen window using the anon key", async () => {
	const page = Array.from({ length: 1000 }, (_, i) => ({ job_id: String(i), location: null, department: null }));
	const last = { job_id: "last", location: null, department: null };
	const request = vi.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(page))
		.mockResolvedValueOnce(Response.json([last]))
		.mockResolvedValueOnce(Response.json([]));
	vi.stubGlobal("fetch", request);
	expect(await fetchNewJobs(cfg, since, until)).toEqual([...page, last].map(row => ({ ...row, h1b_approvals: null })));
	expect(request).toHaveBeenCalledTimes(3);
	for (const [index, args] of request.mock.calls.slice(0, 2).entries()) {
		const req = new Request(...args);
		expect(req.headers.get("apikey")).toBe(cfg.anonKey);
		const url = new URL(req.url);
		expect(url.pathname).toBe("/rest/v1/job");
		const params = url.searchParams;
		expect(params.get("select")).toBe("job_id,org,job_title,location,department,url,job_posting_date,first_seen_at");
		expect(params.get("is_visa")).toBe("eq.true");
		expect(params.getAll("first_seen_at")).toEqual(["gt." + since, "lte." + until]);
		expect(params.get("order")).toBe("first_seen_at.desc,job_id.desc");
		expect(params.get("offset")).toBe(String(index * 1000));
		expect(params.get("limit")).toBe("1000");
	}
});

test("normalizes string and array location and department values and keeps job_posting_date", async () => {
	const rows = [
		{
			job_id: "1",
			org: "Yale",
			job_title: "Researcher",
			location: "New Haven, CT",
			department: [" Research ", "", "Data"],
			url: "https://example.org/1",
			job_posting_date: "2026-12-16",
			first_seen_at: until,
		},
		{
			job_id: "2",
			org: "Duke",
			job_title: "Engineer",
			location: ["  Durham, NC ", ""],
			department: "  ",
			url: "https://example.org/2",
			job_posting_date: null,
			first_seen_at: until,
		},
	];
	vi.stubGlobal("fetch", vi.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(rows)).mockResolvedValueOnce(Response.json([])));
	expect(await fetchNewJobs(cfg, since, until)).toEqual([
		{ ...rows[0], location: ["New Haven, CT"], department: ["Research", "Data"], h1b_approvals: null },
		{ ...rows[1], location: ["Durham, NC"], department: null, h1b_approvals: null },
	]);
});

const row = (job_id: string, org: string | null) => ({ job_id, org, location: null, department: null });

test("adds each employer's approvals, matching names the way the site does", async () => {
	const request = vi.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json([row("1", "The Children's Hospital"), row("2", "Duke"), row("3", null)]))
		.mockResolvedValueOnce(Response.json([{ name: "Childrens Hospital", h1b_approvals: 63 }, { name: "Yale", h1b_approvals: 207 }]));
	vi.stubGlobal("fetch", request);
	const jobs = await fetchNewJobs(cfg, since, until);
	expect(jobs.map(job => job.h1b_approvals)).toEqual([63, null, null]);
	const req = new Request(...request.mock.calls[1]);
	expect(new URL(req.url).pathname).toBe("/rest/v1/company");
	expect(req.headers.get("apikey")).toBe(cfg.anonKey);
});

test("a failed approvals read still returns the jobs", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	vi.stubGlobal("fetch", vi.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json([row("1", "Yale")]))
		.mockResolvedValueOnce(Response.json({ message: "down" }, { status: 400 })));
	expect(await fetchNewJobs(cfg, since, until)).toEqual([{ ...row("1", "Yale"), h1b_approvals: null }]);
	expect(log).toHaveBeenCalledWith("Could not read H-1B approvals");
	log.mockRestore();
});

test("no jobs means no approvals read", async () => {
	const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json([]));
	vi.stubGlobal("fetch", request);
	expect(await fetchNewJobs(cfg, since, until)).toEqual([]);
	expect(request).toHaveBeenCalledTimes(1);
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
