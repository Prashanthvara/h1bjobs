import { expect, test } from "vitest";
import { alertsConfig, cronConfig, dbConfig, linkConfig, rollout } from "@/lib/alerts/config";

const env = {
	SUPABASE_URL: "https://example.supabase.co",
	SUPABASE_SERVICE_ROLE_KEY: "service",
	SUPABASE_ANON_KEY: "anon",
	ALERTS_TOKEN_SECRET: "token",
	TURNSTILE_SECRET_KEY: "turnstile",
};

test.each(Object.keys(env))("names missing or empty %s", (key) => {
	const partial: Record<string, unknown> = { ...env };
	delete partial[key];
	expect(() => alertsConfig(partial)).toThrow(key);
	expect(() => alertsConfig({ ...env, [key]: "" })).toThrow(key);
});

test("defaults to sending disabled and no optional addresses", () => {
	expect(alertsConfig(env)).toEqual({
		supabaseUrl: env.SUPABASE_URL,
		serviceKey: "service",
		anonKey: "anon",
		tokenSecret: "token",
		turnstileSecret: "turnstile",
		siteUrl: "https://h1bcapexemptjobs.com",
		sendingEnabled: false,
		founderEmail: null,
		replyTo: null,
	});
	expect(alertsConfig({ ...env, ALERTS_FOUNDER_EMAIL: "", ALERTS_REPLY_TO: "" }))
		.toMatchObject({ founderEmail: null, replyTo: null });
});

test("strips the site URL's trailing slash and reads optional addresses", () => {
	expect(alertsConfig({
		...env,
		NEXT_PUBLIC_SITE_URL: "https://preview.example.com/",
		ALERTS_FOUNDER_EMAIL: "owner@example.com",
		ALERTS_REPLY_TO: "help@example.com",
	})).toMatchObject({
		siteUrl: "https://preview.example.com",
		founderEmail: "owner@example.com",
		replyTo: "help@example.com",
	});
});

test("only the exact string true enables sending", () => {
	expect(alertsConfig({ ...env, ALERTS_SENDING_ENABLED: "true" }).sendingEnabled).toBe(true);
	for (const value of [true, "TRUE", "true ", "1", "false", ""]) {
		expect(alertsConfig({ ...env, ALERTS_SENDING_ENABLED: value }).sendingEnabled).toBe(false);
	}
});

test("missing and unrecognized rollout modes close signup and stop mail, closed only stops signup", () => {
	for (const mode of [undefined, "PUBLIC", "pilot", "bad"]) {
		expect(rollout({ ALERTS_SIGNUP_MODE: mode })).toEqual({ open: false, canMail: false });
	}
	expect(rollout({ ALERTS_SIGNUP_MODE: "closed" })).toEqual({ open: false, canMail: true });
	expect(rollout({ ALERTS_SIGNUP_MODE: "public" })).toEqual({ open: true, canMail: true });
});

test("opt-outs, suppression and scheduled delivery work independently of Turnstile", () => {
	const db = { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "service" };
	expect(dbConfig(db)).toEqual({ supabaseUrl: env.SUPABASE_URL, serviceKey: "service" });
	expect(linkConfig({ ...db, ALERTS_TOKEN_SECRET: "token" }).tokenSecret).toBe("token");
	expect(cronConfig({ ...env, TURNSTILE_SECRET_KEY: undefined }).anonKey).toBe("anon");
});
