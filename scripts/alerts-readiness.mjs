#!/usr/bin/env node
// Read-only readiness check for email alerts.
// Default mode is strictly local/offline. Pass --remote to run read-only Cloudflare, DNS,
// and Supabase alerts_readiness() checks.
// Security invariant: secret values, API keys, tokens, and pilot email addresses are NEVER printed.
//
// Usage:
//   node scripts/alerts-readiness.mjs [--json] [--strict] [--no-env-files]
//   node scripts/alerts-readiness.mjs --remote [--skip-dns] [--skip-cloudflare] [--skip-supabase]

import { execFile } from "node:child_process";
import dns from "node:dns/promises";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const VALID_SIGNUP_MODES = ["closed", "pilot", "public"];
export const EXPECTED_CRON = "0 * * * *";
export const EXPECTED_EMAIL_BINDING = "EMAIL";
export const EXPECTED_EVENTS_QUEUE = "h1b-email-events";
export const EXPECTED_DLQ = "h1b-email-events-dlq";
export const EXPECTED_PROD_HOSTNAMES = ["h1bcapexemptjobs.com", "www.h1bcapexemptjobs.com"];
export const EXPECTED_READINESS_VERSION = 2;

export const ENV_GROUPS = {
	db: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_ANON_KEY"],
	tokens: ["ALERTS_TOKEN_SECRET"],
	signup: ["TURNSTILE_SECRET_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY"],
	sending: ["ALERTS_SENDING_ENABLED", "ALERTS_FOUNDER_EMAIL", "ALERTS_REPLY_TO"],
	gate: ["ALERTS_SIGNUP_MODE", "ALERTS_PILOT_EMAILS"],
	build: ["NEXT_PUBLIC_ALERTS_ENABLED", "NEXT_PUBLIC_SITE_URL"],
};

export const WORKER_REQUIRED_SECRET_NAMES = [
	"SUPABASE_URL",
	"SUPABASE_ANON_KEY",
	"SUPABASE_SERVICE_ROLE_KEY",
	"ALERTS_TOKEN_SECRET",
	"TURNSTILE_SECRET_KEY",
	"ALERTS_SIGNUP_MODE",
];

export const WORKER_OPTIONAL_SECRET_NAMES = [
	"ALERTS_SENDING_ENABLED",
	"ALERTS_FOUNDER_EMAIL",
	"ALERTS_REPLY_TO",
	"ALERTS_HEARTBEAT_URL",
	"ALERTS_PILOT_EMAILS",
	"REVALIDATE_SECRET",
];

const SECRET_LIKE_ENV_NAMES = [
	"SUPABASE_SERVICE_ROLE_KEY",
	"SUPABASE_ANON_KEY",
	"ALERTS_TOKEN_SECRET",
	"TURNSTILE_SECRET_KEY",
	"CLOUDFLARE_API_TOKEN",
	"ALERTS_HEARTBEAT_URL",
	"REVALIDATE_SECRET",
	"ALERTS_FOUNDER_EMAIL",
	"ALERTS_REPLY_TO",
	"ALERTS_PILOT_EMAILS",
];

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function parseJsonc(raw) {
	let out = "";
	let inString = false;
	let escaped = false;
	for (let i = 0; i < raw.length; i++) {
		const ch = raw[i];
		const next = raw[i + 1];
		if (inString) {
			out += ch;
			if (escaped) {
				escaped = false;
			} else if (ch === "\\") {
				escaped = true;
			} else if (ch === '"') {
				inString = false;
			}
			continue;
		}
		if (ch === '"') {
			inString = true;
			out += ch;
			continue;
		}
		if (ch === "/" && next === "/") {
			while (i < raw.length && raw[i] !== "\n") i++;
			out += "\n";
			continue;
		}
		if (ch === "/" && next === "*") {
			i += 2;
			while (i < raw.length && !(raw[i] === "*" && raw[i + 1] === "/")) i++;
			i++;
			continue;
		}
		out += ch;
	}
	const noTrailingCommas = out.replace(/,(\s*[}\]])/g, "$1");
	return JSON.parse(noTrailingCommas);
}

export function parseEnvText(text) {
	const result = {};
	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) continue;
		const stripped = line.startsWith("export ") ? line.slice(7).trim() : line;
		const eq = stripped.indexOf("=");
		if (eq <= 0) continue;
		const key = stripped.slice(0, eq).trim();
		let value = stripped.slice(eq + 1).trim();
		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1);
		}
		if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
			result[key] = value;
		}
	}
	return result;
}

export function loadEnvSources(repoRoot, opts = {}) {
	const merged = {};
	const sources = {};
	const loadedFiles = [];

	const add = (key, value, source) => {
		if (typeof value === "string" && value.length > 0 && !(key in merged)) {
			merged[key] = value;
			sources[key] = source;
		}
	};

	const baseEnv = opts.env ?? process.env;
	for (const [key, value] of Object.entries(baseEnv)) {
		if (typeof value === "string" && value.length > 0) {
			add(key, value, "process.env");
		}
	}

	if (!opts.noEnvFiles) {
		const candidates = opts.envFile ? [opts.envFile] : [".dev.vars", ".env.local"];
		for (const rel of candidates) {
			const abs = path.isAbsolute(rel) ? rel : path.join(repoRoot, rel);
			if (!existsSync(abs)) continue;
			loadedFiles.push(path.basename(abs));
			const parsed = parseEnvText(readFileSync(abs, "utf8"));
			for (const [key, value] of Object.entries(parsed)) {
				add(key, value, path.basename(abs));
			}
		}
	}

	return { values: merged, sources, loadedFiles };
}

export function createRedactor(envValues = {}) {
	const secrets = new Set();
	for (const name of SECRET_LIKE_ENV_NAMES) {
		const val = envValues[name];
		if (typeof val !== "string") continue;
		if (name === "ALERTS_PILOT_EMAILS") {
			for (const part of val.split(",").map((s) => s.trim()).filter((s) => s.length >= 4)) {
				secrets.add(part);
			}
		} else if (val.length >= 4) {
			secrets.add(val);
		}
	}
	const sortedSecrets = [...secrets].sort((a, b) => b.length - a.length);

	return function redact(input) {
		let text = String(input ?? "");
		for (const secret of sortedSecrets) {
			text = text.replaceAll(secret, "[REDACTED]");
		}
		text = text.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]");
		text = text.replace(/([?&](?:t|token|apikey|key|secret)=)[^&\s"'<>]+/gi, "$1[REDACTED]");
		text = text.replace(/[^\s<>"',;()]+@[^\s<>"',;()]+/g, "[REDACTED_EMAIL]");
		return text;
	};
}

export function parsePilotEmails(raw) {
	if (typeof raw !== "string" || raw.trim().length === 0) {
		return { set: false, totalEntries: 0, validCount: 0, invalidCount: 0 };
	}
	const entries = raw.split(",").map((s) => s.trim()).filter(Boolean);
	let validCount = 0;
	let invalidCount = 0;
	for (const entry of entries) {
		if (EMAIL_RE.test(entry)) validCount++;
		else invalidCount++;
	}
	return { set: true, totalEntries: entries.length, validCount, invalidCount };
}

export function validateSignupConfig(envValues) {
	const checks = [];
	const rawMode = envValues.ALERTS_SIGNUP_MODE?.trim() ?? "";
	const pilot = parsePilotEmails(envValues.ALERTS_PILOT_EMAILS);
	const sendingEnabled = envValues.ALERTS_SENDING_ENABLED === "true";
	const publicEnabled = envValues.NEXT_PUBLIC_ALERTS_ENABLED === "true";
	if ((envValues.ALERTS_DB_SCOPE !== undefined && envValues.ALERTS_DB_SCOPE !== "pilot") ||
		(pilotScope(envValues) && rawMode === "public")) {
		checks.push({ id: "gate.scope", group: "gate", status: "fail", message: "Invalid or conflicting pilot database scope." });
	}

	if (!rawMode) {
		checks.push({
			id: "gate.signup_mode",
			group: "gate",
			status: "warn",
			message: "ALERTS_SIGNUP_MODE is unset (expected closed, pilot, or public; server gate not yet configured).",
		});
		return { mode: null, pilot, sendingEnabled, publicEnabled, checks };
	}

	if (!VALID_SIGNUP_MODES.includes(rawMode)) {
		checks.push({
			id: "gate.signup_mode",
			group: "gate",
			status: "fail",
			message: `ALERTS_SIGNUP_MODE is invalid (must be one of: ${VALID_SIGNUP_MODES.join(", ")}).`,
		});
		return { mode: "invalid", pilot, sendingEnabled, publicEnabled, checks };
	}

	checks.push({
		id: "gate.signup_mode",
		group: "gate",
		status: "pass",
		message: `ALERTS_SIGNUP_MODE=${rawMode}`,
	});

	if (rawMode === "closed") {
		if (publicEnabled) {
			checks.push({
				id: "gate.closed_visibility",
				group: "gate",
				status: "warn",
				message: "NEXT_PUBLIC_ALERTS_ENABLED=true while ALERTS_SIGNUP_MODE=closed (button shown, server should reject new signups).",
			});
		}
	} else if (rawMode === "pilot") {
		if (!pilot.set || pilot.validCount === 0) {
			checks.push({
				id: "gate.pilot_emails",
				group: "gate",
				status: "fail",
				message: "ALERTS_SIGNUP_MODE=pilot requires non-empty valid ALERTS_PILOT_EMAILS (comma-separated).",
			});
		} else if (pilot.invalidCount > 0) {
			checks.push({
				id: "gate.pilot_emails",
				group: "gate",
				status: "fail",
				message: `ALERTS_PILOT_EMAILS has ${pilot.invalidCount} invalid entr${pilot.invalidCount === 1 ? "y" : "ies"} (${pilot.validCount} valid).`,
			});
		} else {
			checks.push({
				id: "gate.pilot_emails",
				group: "gate",
				status: "pass",
				message: `ALERTS_PILOT_EMAILS configured (${pilot.validCount} valid entr${pilot.validCount === 1 ? "y" : "ies"}; values redacted).`,
			});
		}
		if (!sendingEnabled) {
			checks.push({
				id: "gate.pilot_sending",
				group: "sending",
				status: "warn",
				message: "ALERTS_SENDING_ENABLED is not 'true' (pilot signups cannot deliver confirmation or digest mail).",
			});
		}
	} else if (rawMode === "public") {
		const missing = [
			...ENV_GROUPS.db,
			...ENV_GROUPS.tokens,
			...ENV_GROUPS.signup,
		].filter((name) => !envValues[name]);
		if (missing.length > 0) {
			checks.push({
				id: "gate.public_required",
				group: "gate",
				status: "fail",
				message: `ALERTS_SIGNUP_MODE=public is missing required setting name(s): ${missing.join(", ")}.`,
			});
		} else {
			checks.push({
				id: "gate.public_required",
				group: "gate",
				status: "pass",
				message: "All required setting names for public signup are present locally (values not validated).",
			});
		}
		if (!sendingEnabled) {
			checks.push({
				id: "gate.public_sending",
				group: "sending",
				status: "warn",
				message: "ALERTS_SIGNUP_MODE=public while ALERTS_SENDING_ENABLED is not 'true' (sending is paused).",
			});
		}
	}

	if (rawMode !== "pilot" && pilot.invalidCount > 0) {
		checks.push({
			id: "gate.pilot_emails_format",
			group: "gate",
			status: "warn",
			message: `ALERTS_PILOT_EMAILS contains ${pilot.invalidCount} invalid entr${pilot.invalidCount === 1 ? "y" : "ies"} (${pilot.validCount} valid).`,
		});
	}

	return { mode: rawMode, pilot, sendingEnabled, publicEnabled, checks };
}

function pilotScope(env) {
	return env.ALERTS_DB_SCOPE === "pilot" || env.ALERTS_SIGNUP_MODE === "pilot" || !!env.ALERTS_PILOT_EMAILS?.trim();
}

function checkWranglerConfig(repoRoot, pilot) {
	const checks = [];
	const filename = pilot ? "wrangler.pilot.jsonc" : "wrangler.jsonc";
	const wranglerPath = path.join(repoRoot, filename);
	if (!existsSync(wranglerPath)) {
		checks.push({ id: "wrangler.exists", group: "worker", status: "fail", message: `${filename} not found.` });
		return { checks, config: null };
	}

	let cfg;
	try {
		cfg = parseJsonc(readFileSync(wranglerPath, "utf8"));
	} catch (err) {
		checks.push({ id: "wrangler.parse", group: "worker", status: "fail", message: `${filename} parse failed: ${err.message}` });
		return { checks, config: null };
	}

	const entry = pilot ? "worker.pilot.ts" : "worker.ts";
	const mainOk = cfg.main === entry && existsSync(path.join(repoRoot, entry));
	checks.push({
		id: "wrangler.main", group: "worker", status: mainOk ? "pass" : "fail",
		message: mainOk ? `Worker entry ${entry} present.` : `Missing or unexpected entry for ${filename}.`,
	});

	const crons = Array.isArray(cfg.triggers?.crons) ? cfg.triggers.crons : [];
	checks.push({
		id: "wrangler.cron",
		group: "worker",
		status: crons.includes(EXPECTED_CRON) ? "pass" : "fail",
		message: crons.includes(EXPECTED_CRON)
			? `Cron trigger "${EXPECTED_CRON}" configured.`
			: `Missing cron trigger "${EXPECTED_CRON}" (found: ${crons.join(", ") || "none"}).`,
	});

	const sendBindings = Array.isArray(cfg.send_email) ? cfg.send_email.map((b) => b?.name) : [];
	checks.push({
		id: "wrangler.send_email",
		group: "worker",
		status: sendBindings.includes(EXPECTED_EMAIL_BINDING) ? "pass" : "fail",
		message: sendBindings.includes(EXPECTED_EMAIL_BINDING)
			? `Email Sending binding "${EXPECTED_EMAIL_BINDING}" configured.`
			: `Missing send_email binding "${EXPECTED_EMAIL_BINDING}".`,
	});

	const consumers = Array.isArray(cfg.queues?.consumers) ? cfg.queues.consumers : [];
	if (pilot) {
		const isolated = cfg.name === "jobs-alerts-pilot" && cfg.vars?.ALERTS_DB_SCOPE === "pilot" &&
			!consumers.length && !cfg.kv_namespaces?.length && !cfg.d1_databases?.length && !cfg.routes?.length && !cfg.route;
		checks.push({
			id: "wrangler.pilot", group: "worker", status: isolated ? "pass" : "fail",
			message: isolated ? "Pilot Worker isolated from live routes, queues and caches." : "Unsafe pilot Worker configuration.",
		});
		return { checks, config: cfg };
	}
	const eventConsumer = consumers.find((c) => c?.queue === EXPECTED_EVENTS_QUEUE);
	checks.push({
		id: "wrangler.queue_consumer",
		group: "worker",
		status: eventConsumer ? "pass" : "fail",
		message: eventConsumer
			? `Queue consumer "${EXPECTED_EVENTS_QUEUE}" configured (max_retries=${eventConsumer.max_retries ?? "unset"}).`
			: `Missing queue consumer "${EXPECTED_EVENTS_QUEUE}".`,
	});
	checks.push({
		id: "wrangler.dlq",
		group: "worker",
		status: eventConsumer?.dead_letter_queue === EXPECTED_DLQ ? "pass" : "fail",
		message: eventConsumer?.dead_letter_queue === EXPECTED_DLQ
			? `Dead-letter queue "${EXPECTED_DLQ}" configured.`
			: `Expected dead_letter_queue "${EXPECTED_DLQ}" (found: ${eventConsumer?.dead_letter_queue ?? "none"}).`,
	});

	const kvBindings = Array.isArray(cfg.kv_namespaces) ? cfg.kv_namespaces.map((k) => k?.binding) : [];
	checks.push({
		id: "wrangler.kv",
		group: "worker",
		status: kvBindings.includes("NEXT_INC_CACHE_KV") ? "pass" : "warn",
		message: kvBindings.includes("NEXT_INC_CACHE_KV") ? "KV binding NEXT_INC_CACHE_KV configured." : "KV binding NEXT_INC_CACHE_KV missing.",
	});

	const d1Bindings = Array.isArray(cfg.d1_databases) ? cfg.d1_databases.map((d) => d?.binding) : [];
	checks.push({
		id: "wrangler.d1",
		group: "worker",
		status: d1Bindings.includes("NEXT_TAG_CACHE_D1") ? "pass" : "warn",
		message: d1Bindings.includes("NEXT_TAG_CACHE_D1") ? "D1 binding NEXT_TAG_CACHE_D1 configured." : "D1 binding NEXT_TAG_CACHE_D1 missing.",
	});

	checks.push({
		id: "wrangler.observability",
		group: "worker",
		status: cfg.observability?.enabled === true ? "pass" : "warn",
		message: cfg.observability?.enabled === true ? "Worker observability enabled." : "Worker observability is not enabled.",
	});

	return { checks, config: cfg };
}

function checkLocalFiles(repoRoot) {
	const checks = [];
	const migrationsDir = path.join(repoRoot, "supabase", "migrations");
	const migrations = existsSync(migrationsDir) ? readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort() : [];
	for (const expected of ["20261217000000_job_first_seen_at.sql", "20261217000100_h1b_alerts.sql"]) {
		checks.push({
			id: `migrations.${expected}`,
			group: "migrations",
			status: migrations.includes(expected) ? "pass" : "fail",
			message: migrations.includes(expected) ? `Migration file present: ${expected}` : `Missing migration file: ${expected}`,
		});
	}

	const hasReadinessMigration = migrations.some((name) => readFileSync(path.join(migrationsDir, name), "utf8").includes("function public.alerts_readiness("));
	checks.push({
		id: "migrations.alerts_readiness",
		group: "migrations",
		status: hasReadinessMigration ? "pass" : "fail",
		message: hasReadinessMigration
			? "Readiness RPC migration present."
			: "Missing readiness RPC migration (alerts_readiness() v2 RPC will be checked under --remote).",
	});

	const sqlTestsPath = path.join(repoRoot, "supabase", "tests", "alerts.sql");
	checks.push({
		id: "tests.alerts_sql",
		group: "migrations",
		status: existsSync(sqlTestsPath) ? "pass" : "warn",
		message: existsSync(sqlTestsPath) ? "Database assertions file present: supabase/tests/alerts.sql" : "supabase/tests/alerts.sql not found.",
	});

	const workerPath = path.join(repoRoot, "worker.ts");
	if (existsSync(workerPath)) {
		const workerSource = readFileSync(workerPath, "utf8");
		const hasScheduled = /\bscheduled\s*\(/.test(workerSource);
		const hasQueue = /\bqueue\s*\(/.test(workerSource);
		checks.push({
			id: "worker.handlers",
			group: "worker",
			status: hasScheduled && hasQueue ? "pass" : "fail",
			message: hasScheduled && hasQueue
				? "worker.ts exports scheduled() and queue() handlers."
				: `worker.ts missing handler(s): ${[!hasScheduled && "scheduled", !hasQueue && "queue"].filter(Boolean).join(", ")}.`,
		});
	}

	const gitignorePath = path.join(repoRoot, ".gitignore");
	if (existsSync(gitignorePath)) {
		const lines = readFileSync(gitignorePath, "utf8").split(/\r?\n/).map((l) => l.trim());
		const ignoresPreview = lines.some((l) => l === ".alerts-preview" || l === ".alerts-preview/" || l === "/.alerts-preview" || l === "/.alerts-preview/");
		checks.push({
			id: "repo.gitignore_preview",
			group: "repo",
			status: ignoresPreview ? "pass" : "warn",
			message: ignoresPreview
				? ".alerts-preview/ is listed in .gitignore."
				: ".alerts-preview/ is NOT yet listed in .gitignore (integration need before committing preview usage).",
		});
	}

	return { checks, migrations };
}

function checkEnvGroups(envValues, sources, signupState) {
	const checks = [];
	const presence = {};

	for (const [group, names] of Object.entries(ENV_GROUPS)) {
		presence[group] = names.map((name) => ({
			name,
			present: Boolean(envValues[name]),
			source: sources[name] ?? null,
		}));
	}

	const describeMissing = (names) => names.filter((n) => !envValues[n]);

	const missingDb = describeMissing(ENV_GROUPS.db);
	checks.push({
		id: "env.db",
		group: "db",
		status: missingDb.length === 0 ? "pass" : "warn",
		message: missingDb.length === 0
			? "Core DB env names present (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY)."
			: `Missing local DB env name(s): ${missingDb.join(", ")}.`,
	});

	const missingTokens = describeMissing(ENV_GROUPS.tokens);
	checks.push({
		id: "env.tokens",
		group: "tokens",
		status: missingTokens.length === 0 ? "pass" : "warn",
		message: missingTokens.length === 0
			? "Manage/unsubscribe token secret name present (ALERTS_TOKEN_SECRET)."
			: `Missing local token secret name(s): ${missingTokens.join(", ")} (needed for manage and unsubscribe).`,
	});

	const missingSignup = describeMissing(ENV_GROUPS.signup);
	checks.push({
		id: "env.signup",
		group: "signup",
		status: missingSignup.length === 0 ? "pass" : "warn",
		message: missingSignup.length === 0
			? "Signup Turnstile setting names present (TURNSTILE_SECRET_KEY, NEXT_PUBLIC_TURNSTILE_SITE_KEY)."
			: `Missing local Turnstile setting name(s): ${missingSignup.join(", ")} (unsubscribe does not depend on these).`,
	});

	checks.push({
		id: "env.sending_flag",
		group: "sending",
		status: "info",
		message: signupState.sendingEnabled
			? "ALERTS_SENDING_ENABLED is 'true' locally."
			: `ALERTS_SENDING_ENABLED is ${envValues.ALERTS_SENDING_ENABLED ? "not 'true'" : "unset"} locally (sending paused).`,
	});

	const founderSet = Boolean(envValues.ALERTS_FOUNDER_EMAIL);
	checks.push({
		id: "env.watchdog",
		group: "sending",
		status: founderSet ? "pass" : "warn",
		message: founderSet
			? "ALERTS_FOUNDER_EMAIL is set (value redacted)."
			: "ALERTS_FOUNDER_EMAIL is unset (owner watchdog cannot notify).",
	});

	const replyToSet = Boolean(envValues.ALERTS_REPLY_TO);
	checks.push({
		id: "env.reply_to",
		group: "sending",
		status: replyToSet ? "pass" : "info",
		message: replyToSet
			? "ALERTS_REPLY_TO is set (value redacted)."
			: "ALERTS_REPLY_TO is unset (optional Reply-To header omitted).",
	});

	checks.push({
		id: "env.build_flag",
		group: "build",
		status: "info",
		message: signupState.publicEnabled
			? "NEXT_PUBLIC_ALERTS_ENABLED is 'true' locally (build-time visibility flag)."
			: `NEXT_PUBLIC_ALERTS_ENABLED is ${envValues.NEXT_PUBLIC_ALERTS_ENABLED ? "not 'true'" : "unset"} locally (UI hidden at build time).`,
	});

	const siteUrl = envValues.NEXT_PUBLIC_SITE_URL || "https://h1bcapexemptjobs.com";
	let hostname = null;
	try {
		hostname = new URL(siteUrl).hostname;
	} catch {
		checks.push({
			id: "env.site_url",
			group: "build",
			status: "fail",
			message: "NEXT_PUBLIC_SITE_URL is not a valid URL.",
		});
	}
	if (hostname) {
		const normalized = hostname.replace(/^www\./, "");
		const matchesProd = EXPECTED_PROD_HOSTNAMES.includes(hostname) || EXPECTED_PROD_HOSTNAMES.includes(normalized);
		const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
		const status = matchesProd ? "pass" : isLocal && signupState.mode !== "public" && signupState.mode !== "pilot" ? "info" : "warn";
		checks.push({
			id: "env.turnstile_hosts",
			group: "signup",
			status,
			message: matchesProd
				? `Site hostname ${hostname} matches expected Turnstile hosts (${EXPECTED_PROD_HOSTNAMES.join(", ")}).`
				: `Site hostname ${hostname} differs from expected production Turnstile hosts (${EXPECTED_PROD_HOSTNAMES.join(", ")}).`,
		});
	}

	checks.push({
		id: "env.values_note",
		group: "security",
		status: "info",
		message: "Presence of secret names does not prove sending is enabled or that credentials work; verify with functional tests.",
	});

	return { checks, presence };
}

export function checkLocalReadiness(repoRoot, opts = {}) {
	const envBundle = loadEnvSources(repoRoot, opts);
	const wrangler = checkWranglerConfig(repoRoot, pilotScope(envBundle.values));
	const files = checkLocalFiles(repoRoot);
	const signup = validateSignupConfig(envBundle.values);
	const envChecks = checkEnvGroups(envBundle.values, envBundle.sources, signup);

	return {
		checks: [...wrangler.checks, ...files.checks, ...signup.checks, ...envChecks.checks],
		envPresence: envChecks.presence,
		loadedEnvFiles: envBundle.loadedFiles,
		migrations: files.migrations,
		signupMode: signup.mode,
		pilotEmailSummary: {
			set: signup.pilot.set,
			validCount: signup.pilot.validCount,
			invalidCount: signup.pilot.invalidCount,
		},
		_envValues: envBundle.values,
	};
}

async function defaultExecCommand(cmd, args, cwd) {
	const { stdout } = await execFileAsync(cmd, args, {
		cwd,
		timeout: 30_000,
		env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
	});
	return stdout;
}

export function parseWorkerSecretNames(stdout) {
	const trimmed = String(stdout ?? "").trim();
	if (!trimmed) return [];
	const parsed = JSON.parse(trimmed);
	if (!Array.isArray(parsed)) throw new Error("Expected JSON array from wrangler secret list");
	return parsed
		.map((entry) => (typeof entry?.name === "string" ? entry.name : null))
		.filter(Boolean)
		.sort();
}

export async function checkCloudflareRemote({ repoRoot, envValues = {}, redact, execCommand = defaultExecCommand }) {
	const checks = [];
	const secretNames = [];

	try {
		const pilot = pilotScope(envValues);
		const config = pilot ? ["--config", "wrangler.pilot.jsonc"] : [];
		const stdout = await execCommand("npx", ["wrangler", "secret", "list", "--format", "json", ...config], repoRoot);
		const names = parseWorkerSecretNames(stdout);
		secretNames.push(...names);
		const required = pilot ? [...WORKER_REQUIRED_SECRET_NAMES, "ALERTS_PILOT_EMAILS", "ALERTS_PILOT_PASSWORD", "NEXT_PUBLIC_SITE_URL"] : WORKER_REQUIRED_SECRET_NAMES;
		const missing = required.filter((name) => !names.includes(name));
		const optionalPresent = WORKER_OPTIONAL_SECRET_NAMES.filter((name) => names.includes(name));
		checks.push({
			id: "remote.cf.secrets",
			group: "cloudflare",
			status: missing.length === 0 ? "pass" : "fail",
			message: missing.length === 0
				? `Worker has all required secret names (${required.length}).`
				: `Worker is missing required secret name(s): ${missing.join(", ")}.`,
			detail: { presentCount: names.length, missingNames: missing, optionalPresentNames: optionalPresent },
		});
		checks.push({
			id: "remote.cf.sending_secret_name",
			group: "cloudflare",
			status: "info",
			message: names.includes("ALERTS_SENDING_ENABLED")
				? "Worker secret name ALERTS_SENDING_ENABLED is set (value cannot be read remotely; verify functionally)."
				: "Worker secret name ALERTS_SENDING_ENABLED is not set (sending stays paused).",
		});
	} catch (err) {
		checks.push({
			id: "remote.cf.secrets",
			group: "cloudflare",
			status: "warn",
			message: `Could not list Worker secret names via wrangler: ${redact(err.message)}`,
		});
	}

	try {
		const stdout = await execCommand("npx", ["wrangler", "queues", "list"], repoRoot);
		const hasEvents = /\bh1b-email-events(?!-dlq)\b/.test(stdout);
		const hasDlq = stdout.includes(EXPECTED_DLQ);
		checks.push({
			id: "remote.cf.queues",
			group: "cloudflare",
			status: hasEvents && hasDlq ? "pass" : "fail",
			message: hasEvents && hasDlq
				? `Cloudflare queues present: ${EXPECTED_EVENTS_QUEUE}, ${EXPECTED_DLQ}.`
				: `Missing Cloudflare queue(s): ${[!hasEvents && EXPECTED_EVENTS_QUEUE, !hasDlq && EXPECTED_DLQ].filter(Boolean).join(", ")}.`,
		});
	} catch (err) {
		checks.push({
			id: "remote.cf.queues",
			group: "cloudflare",
			status: "warn",
			message: `Could not list Cloudflare queues via wrangler: ${redact(err.message)}`,
		});
	}

	try {
		const events = await execCommand("npx", ["wrangler", "queues", "subscription", "list", EXPECTED_EVENTS_QUEUE, "--json"], repoRoot);
		const subscribed = JSON.parse(events).some(sub => sub.enabled && sub.source?.domain === EXPECTED_PROD_HOSTNAMES[0]
			&& sub.events?.includes("message.bounced") && sub.events?.includes("message.complained"));
		checks.push({
			id: "remote.cf.events", group: "cloudflare", status: subscribed ? "pass" : "fail",
			message: subscribed ? "Active bounce and complaint subscription." : "Missing bounce or complaint subscription.",
		});
		const settings = await execCommand("npx", ["wrangler", "email", "sending", "settings", EXPECTED_PROD_HOSTNAMES[0]], repoRoot);
		const enabled = /Enabled:\s+true/i.test(settings);
		checks.push({
			id: "remote.cf.domain", group: "cloudflare", status: enabled ? "pass" : "warn",
			message: enabled ? "Email Sending enabled for the site domain." : "Check domain enrollment in Email Sending.",
		});
	} catch {
		checks.push({ id: "remote.cf.email", group: "cloudflare", status: "warn", message: "Could not verify event subscription or sender domain." });
	}

	return { checks, secretNames };
}

export async function checkDnsRemote({ domain = "h1bcapexemptjobs.com", resolver = dns, redact = (s) => String(s) }) {
	const checks = [];
	const flatten = (records) => (Array.isArray(records) ? records.map((chunks) => (Array.isArray(chunks) ? chunks.join("") : String(chunks))) : []);

	try {
		const spfRecords = flatten(await resolver.resolveTxt(domain)).filter((r) => r.toLowerCase().startsWith("v=spf1"));
		const ok = spfRecords.length === 1 && spfRecords[0].includes("-all");
		checks.push({
			id: "remote.dns.spf",
			group: "dns",
			status: ok ? "pass" : "warn",
			message: spfRecords.length === 1
				? `Single SPF record found (ends with -all: ${spfRecords[0].includes("-all")}).`
				: `Expected 1 SPF record on ${domain}, found ${spfRecords.length}.`,
		});
	} catch (err) {
		checks.push({
			id: "remote.dns.spf",
			group: "dns",
			status: "warn",
			message: `SPF lookup failed for ${domain}: ${redact(err.message)}`,
		});
	}

	try {
		const dmarcRecords = flatten(await resolver.resolveTxt(`_dmarc.${domain}`)).filter((r) => r.startsWith("v=DMARC1"));
		const record = dmarcRecords[0] ?? "";
		const hasReject = /p=reject/i.test(record);
		const relaxed = /adkim=r/i.test(record) && /aspf=r/i.test(record);
		checks.push({
			id: "remote.dns.dmarc",
			group: "dns",
			status: dmarcRecords.length === 1 && hasReject && relaxed ? "pass" : "warn",
			message: dmarcRecords.length === 1
				? `DMARC record found (p=reject: ${hasReject}, relaxed alignment adkim=r/aspf=r: ${relaxed}).`
				: `Expected 1 DMARC record at _dmarc.${domain}, found ${dmarcRecords.length}.`,
		});
	} catch (err) {
		checks.push({
			id: "remote.dns.dmarc",
			group: "dns",
			status: "warn",
			message: `DMARC lookup failed for _dmarc.${domain}: ${redact(err.message)}`,
		});
	}

	try {
		const bounceTxt = flatten(await resolver.resolveTxt(`cf-bounce._domainkey.${domain}`));
		checks.push({
			id: "remote.dns.cf_bounce_dkim",
			group: "dns",
			status: bounceTxt.length > 0 ? "pass" : "warn",
			message: bounceTxt.length > 0
				? `cf-bounce._domainkey.${domain} TXT record resolves.`
				: `cf-bounce._domainkey.${domain} TXT record empty.`,
		});
	} catch (err) {
		checks.push({
			id: "remote.dns.cf_bounce_dkim",
			group: "dns",
			status: "warn",
			message: `cf-bounce._domainkey.${domain} lookup failed: ${redact(err.message)}`,
		});
	}

	return { checks };
}

function summarizeReadinessPayload(data, redact) {
	const summary = { version: data.version };
	const safeKeys = [
		"ok",
		"migrations",
		"schema_exists",
		"tables",
		"functions",
		"grants",
		"first_seen_column",
		"first_seen_index",
		"first_seen_default",
		"counts",
		"aggregates",
		"missing",
		"checks",
	];
	for (const key of safeKeys) {
		if (key in data) {
			summary[key] = JSON.parse(redact(JSON.stringify(data[key])));
		}
	}
	return summary;
}

export async function checkSupabaseRemote({ envValues, redact, fetchFn = fetch }) {
	const checks = [];
	const supabaseUrl = envValues.SUPABASE_URL?.replace(/\/+$/, "");
	const serviceKey = envValues.SUPABASE_SERVICE_ROLE_KEY;
	const rpc = pilotScope(envValues) ? "pilot_alerts_readiness" : "alerts_readiness";

	if (!supabaseUrl || !serviceKey) {
		checks.push({
			id: "remote.supabase.readiness",
			group: "supabase",
			status: "skip",
			message: `Skipped Supabase ${rpc}() check (missing: ${[!supabaseUrl && "SUPABASE_URL", !serviceKey && "SUPABASE_SERVICE_ROLE_KEY"].filter(Boolean).join(", ")}).`,
		});
		return { checks, readiness: null };
	}

	try {
		const res = await fetchFn(`${supabaseUrl}/rest/v1/rpc/${rpc}`, {
			method: "POST",
			headers: {
				apikey: serviceKey,
				Authorization: `Bearer ${serviceKey}`,
				"Content-Type": "application/json",
			},
			body: "{}",
			signal: AbortSignal.timeout(15_000),
		});

		const text = await res.text();
		if (!res.ok) {
			const missingRpc = res.status === 404 || text.includes("PGRST202");
			checks.push({
				id: "remote.supabase.readiness",
				group: "supabase",
				status: "fail",
				message: missingRpc
					? `Supabase RPC ${rpc}() is not installed (HTTP 404 / PGRST202). Install the v2 readiness RPC migration.`
					: `Supabase RPC ${rpc}() returned HTTP ${res.status}: ${redact(text.slice(0, 200))}`,
			});
			return { checks, readiness: null };
		}

		let data;
		try {
			data = JSON.parse(text);
		} catch {
			checks.push({
				id: "remote.supabase.readiness",
				group: "supabase",
				status: "fail",
				message: `Supabase RPC ${rpc}() returned non-JSON response.`,
			});
			return { checks, readiness: null };
		}

		if (!data || typeof data !== "object" || data.version !== EXPECTED_READINESS_VERSION) {
			checks.push({
				id: "remote.supabase.readiness",
				group: "supabase",
				status: "fail",
				message: `Supabase RPC ${rpc}() returned version=${String(data?.version)} (expected version=${EXPECTED_READINESS_VERSION}).`,
			});
			return { checks, readiness: null };
		}

		const summary = summarizeReadinessPayload(data, redact);
		const explicitFailure =
			data.ok === false ||
			(Array.isArray(data.missing) && data.missing.length > 0) ||
			(Array.isArray(data.checks) && data.checks.some((c) => c?.status === "fail" || c?.ok === false));

		checks.push({
			id: "remote.supabase.readiness",
			group: "supabase",
			status: explicitFailure ? "fail" : "pass",
			message: explicitFailure
				? `Supabase ${rpc}() v2 reported missing items or failing checks.`
				: `Supabase ${rpc}() returned version=2.`,
			detail: summary,
		});
		return { checks, readiness: summary };
	} catch (err) {
		checks.push({
			id: "remote.supabase.readiness",
			group: "supabase",
			status: "fail",
			message: `Supabase ${rpc}() request failed: ${redact(err.message)}`,
		});
		return { checks, readiness: null };
	}
}

export async function runReadiness(opts = {}) {
	const repoRoot = path.resolve(opts.cwd ?? process.cwd());
	const local = checkLocalReadiness(repoRoot, opts);
	const redact = createRedactor(local._envValues);
	const checks = [...local.checks];
	const remote = { executed: Boolean(opts.remote), cloudflare: null, dns: null, supabase: null };

	if (opts.remote) {
		if (!opts.skipCloudflare) {
			const cf = await checkCloudflareRemote({
				repoRoot,
				envValues: local._envValues,
				redact,
				execCommand: opts.execCommand,
				fetchFn: opts.fetchFn,
			});
			checks.push(...cf.checks);
			remote.cloudflare = { secretNames: cf.secretNames };
		}
		if (!opts.skipDns) {
			const siteUrl = pilotScope(local._envValues) ? "https://h1bcapexemptjobs.com" : local._envValues.NEXT_PUBLIC_SITE_URL || "https://h1bcapexemptjobs.com";
			let domain = "h1bcapexemptjobs.com";
			try {
				domain = new URL(siteUrl).hostname.replace(/^www\./, "");
			} catch {
				// Fallback to default apex domain
			}
			const dnsResult = await checkDnsRemote({ domain, resolver: opts.resolver, redact });
			checks.push(...dnsResult.checks);
			remote.dns = { domain };
		}
		if (!opts.skipSupabase) {
			const sb = await checkSupabaseRemote({
				envValues: local._envValues,
				redact,
				fetchFn: opts.fetchFn,
			});
			checks.push(...sb.checks);
			remote.supabase = sb.readiness;
		}
	}

	const redactedChecks = checks.map((c) => ({
		...c,
		message: redact(c.message),
	}));

	const counts = {
		pass: redactedChecks.filter((c) => c.status === "pass").length,
		warn: redactedChecks.filter((c) => c.status === "warn").length,
		fail: redactedChecks.filter((c) => c.status === "fail").length,
		skip: redactedChecks.filter((c) => c.status === "skip").length,
		info: redactedChecks.filter((c) => c.status === "info").length,
	};

	const ok = opts.strict ? counts.fail === 0 && counts.warn === 0 : counts.fail === 0;

	return {
		ok,
		mode: opts.remote ? "local+remote-readonly" : "local-only",
		loadedEnvFiles: local.loadedEnvFiles,
		signupMode: local.signupMode,
		pilotEmailSummary: local.pilotEmailSummary,
		envPresence: local.envPresence,
		counts,
		checks: redactedChecks,
		remote,
	};
}

export function parseReadinessArgs(argv) {
	const args = {
		remote: false,
		strict: false,
		json: false,
		noEnvFiles: false,
		envFile: undefined,
		skipCloudflare: false,
		skipSupabase: false,
		skipDns: false,
		cwd: undefined,
		help: false,
	};
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		const next = () => {
			if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
			return argv[++i];
		};
		switch (arg) {
			case "--remote": args.remote = true; break;
			case "--strict": args.strict = true; break;
			case "--json": args.json = true; break;
			case "--no-env-files": args.noEnvFiles = true; break;
			case "--env-file": args.envFile = next(); break;
			case "--skip-cloudflare": args.skipCloudflare = true; break;
			case "--skip-supabase": args.skipSupabase = true; break;
			case "--skip-dns": args.skipDns = true; break;
			case "--cwd": args.cwd = next(); break;
			case "--help":
			case "-h": args.help = true; break;
			default: throw new Error(`Unknown option: ${arg}`);
		}
	}
	return args;
}

function formatHelp() {
	return [
		"Read-only email alerts readiness check (never prints secret values or pilot emails).",
		"",
		"Usage:",
		"  node scripts/alerts-readiness.mjs [options]",
		"",
		"Options:",
		"  --remote            Run read-only Cloudflare, DNS, and Supabase alerts_readiness() checks",
		"  --skip-cloudflare   Skip wrangler/Cloudflare API checks when --remote is set",
		"  --skip-supabase     Skip Supabase alerts_readiness() RPC check when --remote is set",
		"  --skip-dns          Skip public DNS TXT checks when --remote is set",
		"  --env-file <path>   Read a single env file instead of .dev.vars and .env.local",
		"  --no-env-files      Inspect process.env only",
		"  --cwd <dir>         Override repository root",
		"  --strict            Exit non-zero on warnings as well as failures",
		"  --json              Emit machine-readable JSON (redacted)",
	].join("\n");
}

function printHumanReport(report) {
	const icon = { pass: "PASS", warn: "WARN", fail: "FAIL", skip: "SKIP", info: "INFO" };
	console.log(`Alerts readiness (${report.mode})`);
	console.log(`Env files loaded: ${report.loadedEnvFiles.join(", ") || "none"}`);
	console.log("");
	for (const check of report.checks) {
		console.log(`[${icon[check.status] ?? check.status}] (${check.group}) ${check.message}`);
	}
	console.log("");
	console.log(
		`Summary: ${report.counts.pass} pass, ${report.counts.warn} warn, ${report.counts.fail} fail, ` +
			`${report.counts.skip} skip, ${report.counts.info} info — ${report.ok ? "OK" : "NOT READY"}`,
	);
}

async function main(argv = process.argv.slice(2)) {
	const args = parseReadinessArgs(argv);
	if (args.help) {
		console.log(formatHelp());
		return;
	}
	const report = await runReadiness(args);
	if (args.json) {
		console.log(JSON.stringify(report, null, 2));
	} else {
		printHumanReport(report);
	}
	if (!report.ok) process.exitCode = 1;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
	main().catch((err) => {
		console.error(`alerts-readiness failed: ${err.message}`);
		process.exit(1);
	});
}
