import { beforeEach, expect, test, vi } from "vitest";
import type { ExecutionContext, ScheduledController } from "@cloudflare/workers-types";
import pilot from "./worker.pilot";
import worker from "./worker";

vi.mock("./worker", () => ({
	default: { scheduled: vi.fn(), fetch: vi.fn(async () => new Response("OK")) },
	DOQueueHandler: {}, DOShardedTagCache: {}, BucketCachePurge: {},
}));

const site = "https://pilot.example.org";
const password = "long-example-password-for-tests";
const auth = { Authorization: "Basic " + btoa("pilot:" + password) };
const env = { NEXT_PUBLIC_SITE_URL: site, ALERTS_DB_SCOPE: "pilot", ALERTS_PILOT_PASSWORD: password };
const ctx = {} as ExecutionContext;

function request(path: string, opts: RequestInit = {}, vars: Record<string, string> = env) {
	return pilot.fetch(new Request(site + path, opts) as unknown as Parameters<typeof pilot.fetch>[0], vars as CloudflareEnv, ctx);
}

beforeEach(() => vi.clearAllMocks());

test("private pages and signup require a configured pilot and authentication", async () => {
	expect((await request("/", {}, {})).status).toBe(404);
	expect((await request("/", {}, { ...env, ALERTS_PILOT_PASSWORD: "" })).status).toBe(503);
	expect((await request("/", { headers: auth }, { ...env, NEXT_PUBLIC_SITE_URL: "https://other.example.org" })).status).toBe(404);
	expect((await request("/")).status).toBe(401);
	expect((await request("/api/alerts/subscribe", { method: "POST" })).status).toBe(401);
	expect(worker.fetch).not.toHaveBeenCalled();
	const res = await request("/", { headers: auth });
	expect(res.status).toBe(200);
	expect(res.headers.get("cache-control")).toContain("no-store");
	expect(res.headers.get("x-robots-tag")).toContain("noindex");
	expect(vi.mocked(worker.fetch).mock.calls[0][0].headers.has("authorization")).toBe(false);
});

test("only an unsubscribe POST with a token can reach signature verification without login", async () => {
	expect((await request("/api/alerts/unsubscribe?t=token")).status).toBe(401);
	expect((await request("/api/alerts/unsubscribe", { method: "POST" })).status).toBe(401);
	const body = "List-Unsubscribe=One-Click";
	expect((await request("/api/alerts/unsubscribe?t=token", { method: "POST", body })).status).toBe(200);
	expect(worker.fetch).toHaveBeenCalledTimes(1);
	expect(await vi.mocked(worker.fetch).mock.calls[0][0].text()).toBe(body);
});

test("paused or unscoped pilot never starts scheduled work", async () => {
	const controller = {} as ScheduledController;
	for (const vars of [env, { ALERTS_SENDING_ENABLED: "true" }]) {
		await pilot.scheduled(controller, vars as CloudflareEnv);
	}
	expect(worker.scheduled).not.toHaveBeenCalled();
	await pilot.scheduled(controller, { ...env, ALERTS_SENDING_ENABLED: "true" } as CloudflareEnv);
	expect(worker.scheduled).toHaveBeenCalledOnce();
});
