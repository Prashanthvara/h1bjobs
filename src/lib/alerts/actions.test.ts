import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import {
	guardSubscribe, handleConfirm, handleManage, handleSubscribe, handleUnsubscribe, sendConfirmation, type ActionDeps,
} from "@/lib/alerts/actions";
import type { AlertsDb } from "@/lib/alerts/db";
import { hashToken, newConfirmToken, signManageToken, signUnsubscribeToken } from "@/lib/alerts/tokens";

const now = new Date("2026-12-17T11:00:00Z");
const nowSec = now.getTime() / 1000;
const secret = "test-secret";
const siteUrl = "https://example.org";
const ip = "192.0.2.8";
const signup = { email: "alice@jhu.edu", kind: "state", value: "ohio", turnstileToken: "challenge" };
const accepted = { status: 200, json: { ok: true } };
const reservation = { action: "send", alertId: "a", subscriberId: "s", pendingLastHour: 1 };

function fakeDeps() {
	const pending: Promise<unknown>[] = [];
	const db = {
		subscribe: vi.fn<AlertsDb["subscribe"]>().mockResolvedValue(reservation),
		prepareConfirmation: vi.fn<AlertsDb["prepareConfirmation"]>().mockResolvedValue(true),
		finishConfirmation: vi.fn<AlertsDb["finishConfirmation"]>().mockResolvedValue(true),
		previewConfirmation: vi.fn<AlertsDb["previewConfirmation"]>().mockResolvedValue({ label: "jobs in Ohio" }),
		confirm: vi.fn<AlertsDb["confirm"]>().mockResolvedValue({ ok: false }),
		removeAlert: vi.fn<AlertsDb["removeAlert"]>().mockResolvedValue(true),
		unsubscribe: vi.fn<AlertsDb["unsubscribe"]>().mockResolvedValue(false),
		manageList: vi.fn<AlertsDb["manageList"]>().mockResolvedValue(null),
	};
	const send = vi.fn<ActionDeps["send"]>().mockResolvedValue({ ok: true, messageId: "sent" });
	const verifyTurnstile = vi.fn<ActionDeps["verifyTurnstile"]>().mockResolvedValue(true);
	const deps: ActionDeps = {
		db: db as unknown as AlertsDb, send, verifyTurnstile, now: () => now,
		cfg: {
			siteUrl, tokenSecret: secret, sendingEnabled: true, founderEmail: null, replyTo: null,
			pilot: false, supabaseUrl: siteUrl, serviceKey: "service", anonKey: "anon", turnstileSecret: "secret",
		},
		waitUntil: (promise) => pending.push(promise),
		loadPages: async () => [{ kind: "state", path: "in/ohio", name: "Ohio", count: 40 }],
	};
	return { deps, db, send, pending, verifyTurnstile };
}

test("subscribe returns identical 200 for new, existing, suppressed and disposable addresses", async () => {
	const { deps, db, send, pending } = fakeDeps();
	db.subscribe.mockResolvedValueOnce(reservation)
		.mockResolvedValueOnce({ ...reservation, action: "none" })
		.mockResolvedValueOnce({ ...reservation, action: "none", alertId: null, subscriberId: null })
		.mockResolvedValueOnce({ ...reservation, action: "queue" });
	for (const email of ["new@jhu.edu", "existing@jhu.edu", "blocked@jhu.edu", "queued@jhu.edu", "a@mailinator.com"]) {
		const result = await handleSubscribe({ ...signup, email }, ip, deps);
		expect(result.status).toBe(200);
		expect(JSON.stringify(result.json)).toBe('{"ok":true}');
	}
	await Promise.all(pending);
	expect(db.subscribe).toHaveBeenCalledTimes(4);
	expect(send).toHaveBeenCalledTimes(1);
});

test("rejects malformed requests but silently drops invalid addresses and rejects stale pages", async () => {
	const { deps, db } = fakeDeps();
	for (const body of [null, [], "bad", { kind: "all" }, { ...signup, email: 1 }, { ...signup, kind: "city" },
		{ ...signup, value: undefined }, { ...signup, kind: "all", value: 5 }]) {
		expect(await handleSubscribe(body, ip, deps)).toEqual({ status: 400, json: { ok: false } });
	}
	for (const body of [{ ...signup, email: "bad" }, { ...signup, email: "Kate@jhu.edu" }]) {
		expect(await handleSubscribe(body, ip, deps)).toEqual(accepted);
	}
	expect(db.subscribe).not.toHaveBeenCalled();
	expect((await handleSubscribe({ ...signup, value: "mars" }, ip, deps)).status).toBe(409);
	deps.cfg.sendingEnabled = false;
	expect(await handleSubscribe({ ...signup, kind: "all", value: undefined }, "unknown", deps)).toEqual(accepted);
	expect(db.subscribe).toHaveBeenCalledWith(expect.objectContaining({ value: "", ip: "unknown", ipRange: "unknown" }));
});

test("honeypot and failed turnstile send nothing", async () => {
	const { deps, db, verifyTurnstile, pending, send } = fakeDeps();
	expect(await handleSubscribe({ ...signup, website: "spam" }, ip, deps)).toEqual(accepted);
	verifyTurnstile.mockResolvedValue(false);
	expect((await handleSubscribe(signup, ip, deps)).status).toBe(422);
	verifyTurnstile.mockResolvedValue(null);
	expect((await handleSubscribe(signup, ip, deps)).status).toBe(503);
	expect(verifyTurnstile).toHaveBeenCalledWith("challenge", ip);
	expect(db.subscribe).not.toHaveBeenCalled();
	expect(pending).toHaveLength(0);
	expect(send).not.toHaveBeenCalled();
});

test("label comes from the page list, not the request", async () => {
	const { deps, db, send, pending } = fakeDeps();
	await handleSubscribe({ ...signup, email: " Alice@JHU.edu ", label: "<b>hacked</b>" }, ip, deps);
	expect(db.subscribe).toHaveBeenCalledWith({
		resend: false, email: signup.email, kind: "state", value: "ohio", label: "jobs in Ohio", ip, ipRange: "192.0.2.0/24", now,
	});
	await Promise.all(pending);
	expect(send.mock.calls[0][0].subject).toBe("Confirm your alerts for jobs in Ohio");
});

test("confirm send is deferred to waitUntil and skipped when sending disabled", async () => {
	const { deps, db, send, pending } = fakeDeps();
	let release!: () => void;
	const gate = new Promise<void>((resolve) => { release = resolve; });
	send.mockImplementationOnce(async () => {
		await gate;
		return { ok: true, messageId: "sent" };
	});
	expect(await handleSubscribe(signup, ip, deps)).toEqual(accepted);
	expect(pending).toHaveLength(1);
	await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
	expect(db.finishConfirmation).not.toHaveBeenCalled();
	release();
	await Promise.all(pending);
	const token = send.mock.calls[0][0].text.match(/https:\/\/example\.org\/alerts\/confirm\?t=([\w-]{43})/)![1];
	expect(db.finishConfirmation).toHaveBeenCalledWith({ alertId: "a", tokenHash: await hashToken(token), outcome: "sent", now });

	deps.cfg.sendingEnabled = false;
	await handleSubscribe(signup, ip, deps);
	await sendConfirmation("a", signup.email, "jobs", deps);
	expect(pending).toHaveLength(1);
	expect(send).toHaveBeenCalledOnce();
	expect(db.finishConfirmation).toHaveBeenCalledOnce();
});

test("the hash is persisted before sending and definite throttles enter recovery", async () => {
	const { deps: { db, cfg, send, now } } = fakeDeps();
	vi.mocked(send).mockResolvedValue({ ok: false, error: "quota", retryable: true, suppressed: false });
	await sendConfirmation("a", signup.email, "jobs", { db, cfg, send, now });
	expect(db.prepareConfirmation).toHaveBeenCalledBefore(vi.mocked(send));
	expect(db.finishConfirmation).toHaveBeenCalledWith(expect.objectContaining({ outcome: "retry" }));
});

test("founder gets at most one warning per hour above 20 pending signups", async () => {
	const { deps, db, send, pending } = fakeDeps();
	deps.cfg.founderEmail = "owner@example.org";
	db.subscribe.mockResolvedValueOnce({ ...reservation, pendingLastHour: 20 })
		.mockResolvedValue({ ...reservation, pendingLastHour: 21 });
	for (const [minutes, expected] of [[0, 0], [1, 1], [60, 1], [61, 2]]) {
		deps.now = () => new Date(now.getTime() + minutes * 60000);
		await handleSubscribe(signup, ip, deps);
		expect(send.mock.calls.filter(([message]) => message.to === deps.cfg.founderEmail)).toHaveLength(expected);
	}
	await Promise.all(pending);
	const warnings = send.mock.calls.filter(([message]) => message.to === deps.cfg.founderEmail);
	expect(warnings).toHaveLength(2);
	expect(warnings[0][0].text).toContain("21");
});

test("expired and tampered tokens render the expired state", async () => {
	const { deps, db } = fakeDeps();
	const { token } = await newConfirmToken();
	expect(await handleConfirm(token, deps)).toEqual({ status: 303, redirect: "/alerts/confirm?expired=1" });
	for (const bad of [await signManageToken("s", secret, nowSec, 0), await signManageToken("s", "wrong", nowSec)]) {
		expect(await handleManage(bad, new URLSearchParams("action=unsubscribe"), deps))
			.toEqual({ status: 303, redirect: "/alerts/manage?expired=1" });
	}
	expect(db.unsubscribe).not.toHaveBeenCalled();
});

test("confirmation issues a separate review token without leaking criteria in the redirect", async () => {
	const { deps, db } = fakeDeps();
	const { token, hash } = await newConfirmToken();
	db.confirm.mockResolvedValue({ ok: true, kind: "field", value: "rd", label: "R&D jobs" });
	const result = await handleConfirm(token, deps);
	expect(result).toMatchObject({ status: 303, redirect: "/alerts/confirm?done=1" });
	expect(db.confirm).toHaveBeenCalledWith({ tokenHash: hash, reviewHash: await hashToken(result.reviewToken!), now });
});

test("one-click unsubscribe is 200 even when already unsubscribed", async () => {
	const { deps, db } = fakeDeps();
	const form = new URLSearchParams("List-Unsubscribe=One-Click");
	for (const token of [await signUnsubscribeToken("s", secret), "bad", ""]) {
		expect(await handleUnsubscribe(token, form, deps)).toEqual({ status: 200, text: "Unsubscribed" });
	}
	expect(db.unsubscribe).toHaveBeenCalledExactlyOnceWith({ subscriberId: "s", now });
});

test("unsubscribe page form redirects 303", async () => {
	const { deps } = fakeDeps();
	const token = await signUnsubscribeToken("s", secret);
	expect(await handleUnsubscribe(token, new URLSearchParams(), deps))
		.toEqual({ status: 303, redirect: "/alerts/unsubscribe?done=1" });
	expect(await handleUnsubscribe("bad", new URLSearchParams(), deps))
		.toEqual({ status: 303, redirect: "/alerts/unsubscribe?expired=1" });
});

test("manage remove only touches the token's own subscriber", async () => {
	const { deps, db } = fakeDeps();
	const token = await signManageToken("s", secret, nowSec);
	const form = new URLSearchParams("action=remove&alert=3f2b8c1e-9d4a-4b7e-8a61-0c5d2e7f9a10&subscriberId=other");
	expect(await handleManage(token, form, deps)).toEqual({ status: 303, redirect: `/alerts/manage?t=${token}&done=1` });
	expect(db.removeAlert).toHaveBeenCalledExactlyOnceWith({ subscriberId: "s", alertId: "3f2b8c1e-9d4a-4b7e-8a61-0c5d2e7f9a10" });
	await handleManage(token, new URLSearchParams("action=unsubscribe"), deps);
	expect(db.unsubscribe).toHaveBeenCalledExactlyOnceWith({ subscriberId: "s", now });
});

test("a failing database gives a friendly error redirect, and bad alert ids never reach it", async () => {
	const { deps, db } = fakeDeps();
	db.confirm.mockRejectedValueOnce(new Error("down"));
	expect(await handleConfirm("tok", deps)).toEqual({ status: 303, redirect: "/alerts/confirm?error=1" });
	const token = await signManageToken("s", secret, nowSec);
	const bad = await handleManage(token, new URLSearchParams("action=remove&alert=abc"), deps);
	expect(bad.status).toBe(400);
	expect(db.removeAlert).not.toHaveBeenCalled();
	db.unsubscribe.mockRejectedValueOnce(new Error("down"));
	expect(await handleManage(token, new URLSearchParams("action=unsubscribe"), deps))
		.toEqual({ status: 303, redirect: `/alerts/manage?t=${token}&error=1` });
	const unsubscribeToken = await signUnsubscribeToken("s", secret);
	db.unsubscribe.mockRejectedValueOnce(new Error("down"));
	expect(await handleUnsubscribe(unsubscribeToken, new URLSearchParams(), deps))
		.toEqual({ status: 303, redirect: "/alerts/unsubscribe?error=1" });
});

test("a sign-up for a page with under 25 jobs still reaches the database", async () => {
	const { deps, db } = fakeDeps();
	deps.loadPages = async () => [{ kind: "state", path: "in/ohio", name: "Ohio", count: 5 }];
	await handleSubscribe(signup, ip, deps);
	expect(db.subscribe).toHaveBeenCalledTimes(1);
});

const routeDb = fakeDeps().db;
vi.mock("@/lib/alerts/db", () => ({ createAlertsDb: () => routeDb }));
vi.mock("@opennextjs/cloudflare", () => ({
	getCloudflareContext: vi.fn(async () => ({
		env: {
			SUPABASE_URL: siteUrl, SUPABASE_SERVICE_ROLE_KEY: "service", SUPABASE_ANON_KEY: "anon",
			ALERTS_SIGNUP_MODE: "public", ALERTS_SENDING_ENABLED: "true", EMAIL: { send: vi.fn() },
			ALERTS_TOKEN_SECRET: secret, TURNSTILE_SECRET_KEY: "secret", NEXT_PUBLIC_SITE_URL: siteUrl,
		},
		ctx: { waitUntil: vi.fn() },
	})),
}));

test("RFC 8058 POST accepts a query token without cookies or origin and never redirects", async () => {
	routeDb.unsubscribe.mockClear();
	const { POST } = await import("@/app/api/alerts/unsubscribe/route");
	const token = await signUnsubscribeToken("unknown", secret);
	const url = siteUrl + "/api/alerts/unsubscribe";
	for (const t of [token, "bad"]) {
		const response = await POST(new Request(url + "?t=" + t, { method: "POST", body: "List-Unsubscribe=One-Click" }));
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toContain("text/plain");
		expect(response.headers.has("location")).toBe(false);
		expect(response.headers.has("set-cookie")).toBe(false);
		expect(await response.text()).toBe("Unsubscribed");
	}
	expect(routeDb.unsubscribe).toHaveBeenCalledExactlyOnceWith({ subscriberId: "unknown", now: expect.any(Date) });
	const form = await POST(new Request(url, { method: "POST", body: new URLSearchParams({ t: token }) }));
	expect(form.status).toBe(303);
	expect(form.headers.get("location")).toBe(siteUrl + "/alerts/unsubscribe?done=1");
});

test("alert endpoints expose no GET handlers", async () => {
	for (const route of [
		await import("@/app/api/alerts/confirm/route"), await import("@/app/api/alerts/manage/route"),
		await import("@/app/api/alerts/unsubscribe/route"), await import("@/app/api/alerts/subscribe/route"),
	]) {
		expect(route).not.toHaveProperty("GET");
		expect(route.POST).toBeTypeOf("function");
	}
});

test("GET pages render explicit POST buttons, mask the address and handle invalid tokens", async () => {
	routeDb.unsubscribe.mockClear();
	routeDb.manageList.mockClear();
	const { default: confirm } = await import("@/app/alerts/confirm/page");
	const { default: unsubscribe } = await import("@/app/alerts/unsubscribe/page");
	const { default: manage } = await import("@/app/alerts/manage/page");
	const params = (t: string | string[]) => ({ searchParams: Promise.resolve({ t }) });
	routeDb.manageList.mockResolvedValue({
		email: signup.email, status: "active",
		alerts: [{ id: "a", status: "active", kind: "all", value: "", label: "jobs" }],
	});
	const manageToken = await signManageToken("s", secret, Math.floor(Date.now() / 1000));
	const html = renderToStaticMarkup(await manage(params(manageToken)));
	expect(html).toContain("a•••@jhu.edu");
	expect(html).not.toContain(signup.email);
	expect(html).toContain("Remove");
	expect(html).toContain("Unsubscribe from everything");
	for (const page of [html, renderToStaticMarkup(await confirm(params((await newConfirmToken()).token))),
		renderToStaticMarkup(await unsubscribe(params(await signUnsubscribeToken("s", secret))))]) {
		expect(page).toContain('method="post"');
		expect(page).toContain('name="t"');
	}
	for (const page of [confirm, unsubscribe, manage]) {
		expect(renderToStaticMarkup(await page(params(["bad", "token"])))).toMatch(/expired/i);
		expect(renderToStaticMarkup(await page(params("bad")))).toMatch(/expired/i);
	}
	expect(routeDb.manageList).toHaveBeenCalledExactlyOnceWith({ subscriberId: "s" });
	expect(routeDb.confirm).not.toHaveBeenCalled();
	expect(routeDb.removeAlert).not.toHaveBeenCalled();
	expect(routeDb.unsubscribe).not.toHaveBeenCalled();
});

test("link pages fail safely when verification is unavailable", async () => {
	const { getCloudflareContext } = await import("@opennextjs/cloudflare");
	const { default: manage } = await import("@/app/alerts/manage/page");
	const { default: unsubscribe } = await import("@/app/alerts/unsubscribe/page");
	for (const page of [manage, unsubscribe]) {
		vi.mocked(getCloudflareContext).mockImplementationOnce(() => { throw new Error("missing binding"); });
		const html = renderToStaticMarkup(await page({ searchParams: Promise.resolve({ t: "bad" }) }));
		expect(html).toMatch(/try again/i);
		expect(html).not.toContain("<form");
	}
});

vi.mock("@/lib/siteData", () => ({ fetchRecentLandingJobs: async () => ({ rows: [], error: null }) }));
vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));

test("private alert links stay out of robots, sitemap and the analytics beacon", async () => {
	const { default: robots } = await import("@/app/robots");
	const { default: sitemap } = await import("@/app/sitemap");
	const { usePathname } = await import("next/navigation");
	const { CloudflareAnalytics } = await import("@/components/CloudflareAnalytics");
	expect(robots().rules).toMatchObject({ disallow: expect.arrayContaining(["/alerts"]) });
	expect((await sitemap()).some(({ url }) => new URL(url).pathname.startsWith("/alerts"))).toBe(false);
	vi.stubEnv("NODE_ENV", "production");
	vi.stubEnv("NEXT_PUBLIC_CF_BEACON_TOKEN", "beacon");
	try {
		for (const path of ["/alerts", "/alerts/confirm", "/alerts/manage", "/alerts/unsubscribe"]) {
			vi.mocked(usePathname).mockReturnValue(path);
			expect(CloudflareAnalytics()).toBeNull();
		}
		vi.mocked(usePathname).mockReturnValue("/");
		expect(CloudflareAnalytics()).not.toBeNull();
	} finally {
		vi.unstubAllEnvs();
	}
});

vi.mock("@/lib/alerts/turnstile", () => ({ verifyTurnstile: vi.fn().mockResolvedValue(true) }));

test("subscribe route validates JSON and passes the real IP and allowed hostnames", async () => {
	const { POST } = await import("@/app/api/alerts/subscribe/route");
	const { verifyTurnstile } = await import("@/lib/alerts/turnstile");
	const url = siteUrl + "/api/alerts/subscribe";
	expect((await POST(new Request(url, { method: "POST", body: "{" }))).status).toBe(400);
	for (const visitor of [ip, "unknown"]) {
		const response = await POST(new Request(url, {
			method: "POST", headers: visitor === ip ? { "CF-Connecting-IP": ip } : {},
			body: JSON.stringify({ ...signup, kind: "all", value: "" }),
		}));
		expect(response.status).toBe(200);
		expect(await response.text()).toBe('{"ok":true}');
		expect(verifyTurnstile).toHaveBeenLastCalledWith({
			token: "challenge", secret: "secret", ip: visitor,
			hostnames: ["example.org", "www.example.org"], action: "alert-signup",
		});
		expect(routeDb.subscribe).toHaveBeenLastCalledWith(expect.objectContaining({ ip: visitor }));
	}
});

test("a thrown setup error returns a retryable response and logs a fixed string", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	const result = await guardSubscribe(async () => { throw new Error("Missing SUPABASE_URL for alice@jhu.edu"); });
	expect(result.status).toBe(503);
	expect(log).toHaveBeenCalledWith("Alert signup could not be processed");
	await expect(guardSubscribe(async () => ({ status: 400, json: { ok: false } }))).resolves.toEqual({ status: 400, json: { ok: false } });
});

test("pilot hides nonmembers, stale targets return 409 and data outages return 503", async () => {
	const { deps, db } = fakeDeps();
	deps.recipients = ["pilot@example.org"];
	expect(await handleSubscribe(signup, ip, deps)).toEqual(accepted);
	expect(db.subscribe).not.toHaveBeenCalled();
	deps.recipients = null;
	expect((await handleSubscribe({ ...signup, version: 9 }, ip, deps)).status).toBe(409);
	deps.loadPages = vi.fn().mockRejectedValue(new Error("offline"));
	expect((await handleSubscribe(signup, ip, deps)).status).toBe(503);
	db.subscribe.mockRejectedValueOnce(new Error("offline"));
	expect((await handleSubscribe({ ...signup, kind: "all", value: "" }, ip, deps)).status).toBe(503);
	expect(deps.loadPages).toHaveBeenCalledOnce();
});

test("v2 accepts both validated facets, including a resend with zero current intersections", async () => {
	const { deps, db } = fakeDeps();
	deps.loadPages = async () => [
		{ kind: "field", name: "Research", path: "research", count: 1 },
		{ kind: "state", name: "Florida", path: "in/florida", count: 1 },
	];
	const body = { ...signup, version: 2, kind: "field_state", value: "research/florida", resend: true };
	expect(await handleSubscribe(body, ip, deps)).toEqual(accepted);
	expect(db.subscribe).toHaveBeenCalledWith(expect.objectContaining({ resend: true, label: "research jobs in Florida" }));
});

test("disabled or unconfigured signup returns an outage before any storage", async () => {
	const { getCloudflareContext } = await import("@opennextjs/cloudflare");
	const { POST } = await import("@/app/api/alerts/subscribe/route");
	routeDb.subscribe.mockClear();
	for (const mode of ["closed", "pilot", "public"]) {
		vi.mocked(getCloudflareContext).mockResolvedValueOnce({
			env: { ALERTS_SIGNUP_MODE: mode },
		} as unknown as ReturnType<typeof getCloudflareContext>);
		expect((await POST(new Request(siteUrl, { method: "POST", body: JSON.stringify(signup) }))).status).toBe(503);
	}
	expect(routeDb.subscribe).not.toHaveBeenCalled();
});
