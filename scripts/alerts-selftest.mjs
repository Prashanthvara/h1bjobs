#!/usr/bin/env node
// Offline self-test suite for scripts/alerts-preview.mjs, alerts-fixtures.mjs,
// and alerts-readiness.mjs. Runs with zero network calls, zero production access,
// and zero live email bindings.
//
// Usage: node --test scripts/alerts-selftest.mjs

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { pilotSql } from "./alerts-pilot-sql.mjs";
import { buildFixture, DEFAULT_CUTOFF, FIXTURE_NAMES } from "./alerts-fixtures.mjs";
import { loadAlertsModules } from "./alerts-loader.mjs";
import {
	createFakeSender,
	parsePreviewArgs,
	renderFixturePreview,
	runLoadSimulation,
	writePreviewArtifacts,
} from "./alerts-preview.mjs";
import {
	createRedactor,
	parseEnvText,
	parseJsonc,
	parsePilotEmails,
	parseWorkerSecretNames,
	runReadiness,
	validateSignupConfig,
} from "./alerts-readiness.mjs";

function makeTempRepo({
	wrangler = null,
	envText = null,
	gitignore = "/.alerts-preview/\n",
	migrations = ["20261217000000_job_first_seen_at.sql", "20261217000100_h1b_alerts.sql", "20261221000000_alert_delivery.sql"],
} = {}) {
	const dir = mkdtempSync(path.join(os.tmpdir(), "alerts-selftest-"));
	mkdirSync(path.join(dir, "supabase", "migrations"), { recursive: true });
	mkdirSync(path.join(dir, "supabase", "tests"), { recursive: true });
	for (const name of migrations) {
		writeFileSync(path.join(dir, "supabase", "migrations", name), name.includes("alert_delivery") ? "create function public.alerts_readiness()" : "-- migration\n");
	}
	writeFileSync(path.join(dir, "supabase", "tests", "alerts.sql"), "-- test\n");
	writeFileSync(path.join(dir, "worker.ts"), "export default { async scheduled() {}, async queue() {} };\n");
	if (gitignore !== null) writeFileSync(path.join(dir, ".gitignore"), gitignore);
	if (envText !== null) writeFileSync(path.join(dir, ".dev.vars"), envText);

	const defaultWrangler = `{
		// Comment with URL https://example.com
		"name": "jobs",
		"main": "worker.ts",
		"triggers": { "crons": ["0 * * * *"] },
		"send_email": [{ "name": "EMAIL" }],
		"queues": {
			"consumers": [{
				"queue": "h1b-email-events",
				"max_retries": 5,
				"dead_letter_queue": "h1b-email-events-dlq",
			}]
		},
		"kv_namespaces": [{ "binding": "NEXT_INC_CACHE_KV", "id": "kv-id" }],
		"d1_databases": [{ "binding": "NEXT_TAG_CACHE_D1", "database_id": "d1-id" }],
		"observability": { "enabled": true },
	}`;
	writeFileSync(path.join(dir, "wrangler.jsonc"), wrangler ?? defaultWrangler);
	writeFileSync(path.join(dir, "worker.pilot.ts"), "// pilot entry");
	writeFileSync(path.join(dir, "wrangler.pilot.jsonc"), readFileSync(new URL("../wrangler.pilot.jsonc", import.meta.url)));
	return dir;
}

describe("alerts-preview (offline synthetic)", () => {
	test("loads real buildDigest/digestEmail modules and produces reproducible output", async () => {
		const mod = await loadAlertsModules();
		assert.equal(typeof mod.buildDigest, "function");
		assert.equal(typeof mod.digestEmail, "function");

		const a = renderFixturePreview(buildFixture("default-replay", { cutoffIso: DEFAULT_CUTOFF }), mod);
		const b = renderFixturePreview(buildFixture("default-replay", { cutoffIso: DEFAULT_CUTOFF, shuffle: true, seed: 99 }), mod);

		assert.equal(a.summary.totalMatches, 330);
		assert.equal(a.summary.shownCount, 8);
		assert.ok(a.summary.uniqueFeaturedEmployerCount >= 6);
		assert.deepEqual(a.summary.featuredJobIds, b.summary.featuredJobIds);
		assert.equal(a.email.html, b.email.html);
		assert.equal(a.email.text, b.email.text);
		assert.ok(a.summary.featuredPostingDateSample.length > 0);
	});

	test("all fixtures carry job_posting_date property and invented recipient domains", async () => {
		const mod = await loadAlertsModules();
		for (const name of FIXTURE_NAMES) {
			const fixture = buildFixture(name, { cutoffIso: DEFAULT_CUTOFF });
			assert.match(fixture.recipient, /@example\.invalid$/);
			for (const job of fixture.jobs) {
				assert.ok("job_posting_date" in job, `${name}/${job.job_id} missing job_posting_date`);
			}
			const preview = renderFixturePreview(fixture, mod);
			assert.equal(preview.summary.fixture, name);
		}
	});

	test("single-employer batch fills all 8 slots from one employer", async () => {
		const mod = await loadAlertsModules();
		const preview = renderFixturePreview(buildFixture("single-employer-batch"), mod);
		assert.equal(preview.summary.totalMatches, 60);
		assert.equal(preview.summary.shownCount, 8);
		assert.equal(preview.summary.uniqueFeaturedEmployerCount, 1);
	});

	test("sparse and empty windows record accurate skip reasons", async () => {
		const mod = await loadAlertsModules();
		const sparse = renderFixturePreview(buildFixture("sparse-results"), mod);
		assert.equal(sparse.summary.totalMatches, 2);
		assert.equal(sparse.summary.skipped, false);
		assert.ok(sparse.summary.skippedReasons.includes("pre_cutoff_excluded:1"));
		assert.ok(sparse.summary.skippedReasons.includes("no_matches_for_alert:jobs in Wyoming"));

		const empty = renderFixturePreview(buildFixture("empty-window"), mod);
		assert.equal(empty.summary.totalMatches, 0);
		assert.equal(empty.summary.skipped, true);
		assert.equal(empty.email, null);
		assert.ok(empty.summary.skippedReasons.includes("no_matching_jobs_after_cutoff"));
	});

	test("overlapping filters and field_state research/florida report diagnostics cleanly", async () => {
		const mod = await loadAlertsModules();
		const overlap = renderFixturePreview(buildFixture("overlapping-filters"), mod);
		assert.equal(overlap.summary.totalMatches, 16);
		const researchSection = overlap.summary.sections.find((s) => s.label === "research jobs");
		assert.equal(researchSection.total, 12);
		assert.ok(overlap.summary.sections.some((s) => s.label === "Other new jobs" && s.total === 4));
		assert.ok(!overlap.summary.skippedReasons.some((r) => r.startsWith("no_matches_for_alert:")));

		const fieldState = renderFixturePreview(buildFixture("field-state-overlap"), mod);
		assert.equal(fieldState.summary.alerts[0].value, "research/florida");
		assert.equal(fieldState.summary.sections.find(s => s.label === "research jobs in Florida").total, 5);
		assert.equal(fieldState.summary.sections.find(s => s.label === "research jobs").total, 4);
	});

	test("edge-cases fixture escapes HTML, drops unsafe URLs, and respects microseconds", async () => {
		const mod = await loadAlertsModules();
		const preview = renderFixturePreview(buildFixture("edge-cases"), mod);
		assert.ok(preview.summary.featuredJobIds.includes("edge-micro-gt"));
		assert.ok(!preview.summary.featuredJobIds.includes("edge-micro-eq"));
		assert.ok(!preview.email.html.includes("<script>alert(1)</script>"));
		assert.ok(preview.email.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
		assert.ok(!preview.email.html.includes('href="javascript:'));
		assert.ok(!preview.email.html.includes('href="/relative'));
		if (preview.summary.excluded) {
			// Post-section-4 buildDigestReport excludes non-http(s) URLs before section matching.
			assert.equal(preview.summary.excluded.invalid_url, 2);
			assert.equal(preview.summary.missingOrUnsafeUrls, 0);
		} else {
			assert.equal(preview.summary.missingOrUnsafeUrls, 2);
		}
	});

	test("writes HTML, TXT, JSON, and manifest artifacts to explicit output dir", async () => {
		const mod = await loadAlertsModules();
		const outDir = mkdtempSync(path.join(os.tmpdir(), "alerts-preview-out-"));
		try {
			const rendered = [
				renderFixturePreview(buildFixture("sparse-results"), mod),
				renderFixturePreview(buildFixture("empty-window"), mod),
			];
			const sim = await runLoadSimulation(mod, { subscribers: 12, jobs: 40, seed: 7 });
			const written = writePreviewArtifacts(outDir, rendered, sim);
			assert.ok(written.some((p) => p.endsWith("sparse-results.html")));
			assert.ok(written.some((p) => p.endsWith("sparse-results.txt")));
			assert.ok(written.some((p) => p.endsWith("empty-window.json")));
			assert.ok(!written.some((p) => p.endsWith("empty-window.html")));
			assert.ok(written.some((p) => p.endsWith("load-simulation.json")));
			const manifest = JSON.parse(readFileSync(path.join(outDir, "manifest.json"), "utf8"));
			assert.equal(manifest.fixtureCount, 2);
			assert.equal(manifest.mode, "fake-sender-only");
		} finally {
			rmSync(outDir, { recursive: true, force: true });
		}
	});

	test("timed load simulation uses fake sender only with zero duplicate recipients", async () => {
		const mod = await loadAlertsModules();
		const sender = createFakeSender();
		await sender.send({ to: "a@example.invalid", subject: "s", html: "<p>hi</p>", text: "hi", headers: { "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
		assert.equal(sender.stats().count, 1);
		assert.equal(sender.stats().duplicateRecipients, 0);

		const sim = await runLoadSimulation(mod, { subscribers: 30, jobs: 120, seed: 42 });
		assert.equal(sim.mode, "offline-fake-sender");
		assert.equal(sim.duplicateRecipients, 0);
		assert.equal(sim.attemptedSends + sim.skipped, 30);
		assert.ok(sim.skipped > 0); // Wyoming template has zero synthetic jobs
		assert.ok(sim.wallMs >= 0);
		assert.equal(sim.withinWorkerBudget, true);
		assert.equal(sim.withinSubrequestLimit, true);
	});

	test("parsePreviewArgs parses flags and rejects invalid input", () => {
		const parsed = parsePreviewArgs(["-f", "sparse-results,empty-window", "--shuffle", "--seed", "11", "--no-write"]);
		assert.deepEqual(parsed.fixtures, ["sparse-results", "empty-window"]);
		assert.equal(parsed.shuffle, true);
		assert.equal(parsed.seed, 11);
		assert.equal(parsed.write, false);
		assert.throws(() => parsePreviewArgs(["--cutoff", "not-a-date"]));
		assert.throws(() => parsePreviewArgs(["--since", "Tuesday"]));
		assert.throws(() => parsePreviewArgs(["--unknown"]));
	});
});

describe("alerts-readiness (local + mocked remote, no secret leaks)", () => {
	test("parseJsonc handles comments, URLs in strings, and trailing commas", () => {
		const parsed = parseJsonc(`{
			// line comment
			"url": "https://example.com//keep", /* block comment */
			"list": [1, 2,],
		}`);
		assert.deepEqual(parsed, { url: "https://example.com//keep", list: [1, 2] });
	});

	test("parseEnvText and parsePilotEmails handle quotes and never leak emails", () => {
		const env = parseEnvText(`
			# comment
			export ALERTS_SIGNUP_MODE="pilot"
			ALERTS_PILOT_EMAILS='alice@example.org, bob@example.edu, not-an-email'
		`);
		assert.equal(env.ALERTS_SIGNUP_MODE, "pilot");
		const pilot = parsePilotEmails(env.ALERTS_PILOT_EMAILS);
		assert.deepEqual(pilot, { set: true, totalEntries: 3, validCount: 2, invalidCount: 1 });
	});

	test("validateSignupConfig enforces closed, pilot, and public gates", () => {
		const invalid = validateSignupConfig({ ALERTS_SIGNUP_MODE: "beta" });
		assert.ok(invalid.checks.some((c) => c.id === "gate.signup_mode" && c.status === "fail"));

		const closed = validateSignupConfig({ ALERTS_SIGNUP_MODE: "closed" });
		assert.ok(closed.checks.some((c) => c.id === "gate.signup_mode" && c.status === "pass"));

		const emptyPilot = validateSignupConfig({ ALERTS_SIGNUP_MODE: "pilot", ALERTS_PILOT_EMAILS: "" });
		assert.ok(emptyPilot.checks.some((c) => c.id === "gate.pilot_emails" && c.status === "fail"));

		const okPilot = validateSignupConfig({
			ALERTS_SIGNUP_MODE: "pilot",
			ALERTS_PILOT_EMAILS: "tester1@example.org,tester2@example.edu",
			ALERTS_SENDING_ENABLED: "true",
		});
		const pilotJson = JSON.stringify(okPilot);
		assert.ok(!pilotJson.includes("tester1@example.org"));
		assert.ok(!pilotJson.includes("tester2@example.edu"));
		assert.ok(okPilot.checks.some((c) => c.id === "gate.pilot_emails" && c.status === "pass"));

		const incompletePublic = validateSignupConfig({ ALERTS_SIGNUP_MODE: "public" });
		assert.ok(incompletePublic.checks.some((c) => c.id === "gate.public_required" && c.status === "fail"));
	});

	test("redactor strips secret values, bearer tokens, query tokens, and emails", () => {
		const redact = createRedactor({
			SUPABASE_SERVICE_ROLE_KEY: "super-secret-service-key-123",
			ALERTS_PILOT_EMAILS: "pilot-user@example.org,second@example.edu",
		});
		const cleaned = redact(
			"err super-secret-service-key-123 Bearer abc.def.ghi ?t=tok123&apikey=k999 pilot-user@example.org",
		);
		assert.ok(!cleaned.includes("super-secret-service-key-123"));
		assert.ok(!cleaned.includes("abc.def.ghi"));
		assert.ok(!cleaned.includes("tok123"));
		assert.ok(!cleaned.includes("k999"));
		assert.ok(!cleaned.includes("pilot-user@example.org"));
	});

	test("local readiness passes on valid fixture repo and never leaks env values", async () => {
		const dir = makeTempRepo({
			envText: [
				"SUPABASE_URL=https://proj.supabase.co",
				"SUPABASE_SERVICE_ROLE_KEY=secret-role-value-xyz",
				"SUPABASE_ANON_KEY=secret-anon-value-xyz",
				"ALERTS_TOKEN_SECRET=secret-token-value-xyz",
				"TURNSTILE_SECRET_KEY=secret-turnstile-value-xyz",
				"NEXT_PUBLIC_TURNSTILE_SITE_KEY=site-key-public",
				"ALERTS_FOUNDER_EMAIL=owner-private@example.org",
				"ALERTS_SIGNUP_MODE=pilot",
				"ALERTS_PILOT_EMAILS=pilot-private@example.org",
				"ALERTS_SENDING_ENABLED=true",
			].join("\n"),
		});
		try {
			const report = await runReadiness({ cwd: dir, env: {} });
			assert.equal(report.ok, true);
			assert.equal(report.mode, "local-only");
			const serialized = JSON.stringify(report);
			for (const forbidden of [
				"secret-role-value-xyz",
				"secret-anon-value-xyz",
				"secret-token-value-xyz",
				"secret-turnstile-value-xyz",
				"owner-private@example.org",
				"pilot-private@example.org",
			]) {
				assert.ok(!serialized.includes(forbidden), `Leaked ${forbidden}`);
			}
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("remote readiness mocks Cloudflare, DNS, and Supabase alerts_readiness() v2", async () => {
		const dir = makeTempRepo();
		try {
			const secretVal = "mock-service-role-secret-999";
			const env = {
				SUPABASE_URL: "https://mock.supabase.co",
				SUPABASE_SERVICE_ROLE_KEY: secretVal,
				SUPABASE_ANON_KEY: "mock-anon-key-999",
				ALERTS_TOKEN_SECRET: "mock-token-secret-999",
				TURNSTILE_SECRET_KEY: "mock-turnstile-secret-999",
				NEXT_PUBLIC_TURNSTILE_SITE_KEY: "mock-site-key",
				ALERTS_FOUNDER_EMAIL: "founder@example.org",
				ALERTS_SIGNUP_MODE: "public",
				ALERTS_SENDING_ENABLED: "true",
			};

			const execCommand = async (_cmd, args) => {
				if (args.includes("subscription")) return JSON.stringify([{
					enabled: true, source: { domain: "h1bcapexemptjobs.com" },
					events: ["message.bounced", "message.complained"],
				}]);
				if (args.includes("settings")) return "Enabled: true";
				if (args.includes("secret")) {
					return JSON.stringify([
						{ name: "SUPABASE_URL" },
						{ name: "SUPABASE_ANON_KEY" },
						{ name: "SUPABASE_SERVICE_ROLE_KEY" },
						{ name: "ALERTS_TOKEN_SECRET" },
						{ name: "TURNSTILE_SECRET_KEY" },
						{ name: "ALERTS_SENDING_ENABLED" },
						{ name: "ALERTS_SIGNUP_MODE" },
					]);
				}
				return "h1b-email-events\nh1b-email-events-dlq\n";
			};

			const resolver = {
				async resolveTxt(host) {
					if (host.startsWith("_dmarc.")) return [["v=DMARC1; p=reject; adkim=r; aspf=r; rua=mailto:dmarc@example.org"]];
					if (host.startsWith("cf-bounce._domainkey.")) return [["v=DKIM1; p=abc"]];
					return [["v=spf1 include:_spf.mx.cloudflare.net -all"]];
				},
			};

			const fetchFn = async (url, init) => {
				assert.ok(String(url).endsWith("/rest/v1/rpc/alerts_readiness"));
				assert.equal(init.method, "POST");
				return new Response(JSON.stringify({ version: 2, ok: true, counts: { subscribers: 0 } }), {
					status: 200,
					headers: { "Content-Type": "application/json" },
				});
			};

			const report = await runReadiness({
				cwd: dir,
				env,
				noEnvFiles: true,
				remote: true,
				execCommand,
				resolver,
				fetchFn,
			});

			assert.equal(report.ok, true);
			assert.equal(report.remote.supabase.version, 2);
			assert.ok(report.checks.some((c) => c.id === "remote.cf.secrets" && c.status === "pass"));
			assert.ok(report.checks.some((c) => c.id === "remote.cf.queues" && c.status === "pass"));
			assert.ok(report.checks.some((c) => c.id === "remote.dns.dmarc" && c.status === "pass"));
			assert.ok(report.checks.some((c) => c.id === "remote.supabase.readiness" && c.status === "pass"));
			assert.ok(!JSON.stringify(report).includes(secretVal));
			assert.ok(!JSON.stringify(report).includes("founder@example.org"));
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("remote readiness fails on wrong alerts_readiness() version and redacts echoed secrets", async () => {
		const dir = makeTempRepo();
		try {
			const leakedSecret = "do-not-leak-this-secret-456";
			const env = {
				SUPABASE_URL: "https://mock.supabase.co",
				SUPABASE_SERVICE_ROLE_KEY: leakedSecret,
				ALERTS_SIGNUP_MODE: "closed",
			};
			const fetchFn = async () =>
				new Response(`error echoing ${leakedSecret} and user@example.org`, { status: 500 });

			const report = await runReadiness({
				cwd: dir,
				env,
				noEnvFiles: true,
				remote: true,
				skipCloudflare: true,
				skipDns: true,
				fetchFn,
			});
			assert.equal(report.ok, false);
			const serialized = JSON.stringify(report);
			assert.ok(!serialized.includes(leakedSecret));
			assert.ok(!serialized.includes("user@example.org"));
			assert.ok(report.checks.some((c) => c.id === "remote.supabase.readiness" && c.status === "fail"));

			const wrongVersion = await runReadiness({
				cwd: dir,
				env,
				noEnvFiles: true,
				remote: true,
				skipCloudflare: true,
				skipDns: true,
				fetchFn: async () => new Response(JSON.stringify({ version: 1 }), { status: 200 }),
			});
			assert.equal(wrongVersion.ok, false);
			assert.ok(wrongVersion.checks.some((c) => c.message.includes("expected version=2")));
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("parseWorkerSecretNames returns sorted names only", () => {
		const names = parseWorkerSecretNames(JSON.stringify([{ name: "Z_KEY", type: "secret_text" }, { name: "A_KEY" }]));
		assert.deepEqual(names, ["A_KEY", "Z_KEY"]);
	});
});

test("pilot DDL creates an isolated namespace without changing jobs, extensions or live alerts", () => {
	const sql = pilotSql();
	assert.match(sql, /^begin;/);
	assert.match(sql, /create schema h1b_alerts_pilot;/);
	assert.match(sql, /public\.pilot_alerts_readiness\(\)/);
	assert.doesNotMatch(sql, /\bh1b_alerts\b|\bpublic\.(?!pilot_alerts_)|create extension/i);
	assert.match(sql, /commit;\s*$/);
});

test("closed pilot readiness checks the pilot Worker and RPC, even with no addresses", async () => {
	const calls = [];
	const result = await runReadiness({
		env: { ALERTS_DB_SCOPE: "pilot", ALERTS_SIGNUP_MODE: "closed",
			SUPABASE_URL: "https://mock.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-secret" },
		noEnvFiles: true, remote: true, skipDns: true,
		execCommand: async (_, args) => { calls.push(args); return "[]"; },
		fetchFn: async (url) => { calls.push(url); return Response.json({ version: 2 }); },
	});
	assert.ok(calls.some((args) => args.includes("wrangler.pilot.jsonc")));
	assert.ok(calls.includes("https://mock.supabase.co/rest/v1/rpc/pilot_alerts_readiness"));
	assert.ok(result.checks.some(c => c.id === "wrangler.pilot" && c.status === "pass"));
	assert.ok(validateSignupConfig({ ALERTS_DB_SCOPE: "pilot", ALERTS_SIGNUP_MODE: "public" })
		.checks.some(c => c.id === "gate.scope" && c.status === "fail"));
});
