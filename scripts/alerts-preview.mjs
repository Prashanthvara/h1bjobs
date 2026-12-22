#!/usr/bin/env node
// Offline synthetic preview and timed load simulation for email alerts.
// Uses only the existing buildDigest/digestEmail interfaces and a fake in-memory sender.
// Never uses a live EMAIL binding, never touches Supabase, and never sends email.
//
// Usage:
//   node scripts/alerts-preview.mjs [--fixture <name|all>] [--cutoff <iso>] [--out .alerts-preview]
//   node scripts/alerts-preview.mjs --simulate-load [--subscribers 100] [--jobs 330] [--send-delay-ms 0]
//   node scripts/alerts-preview.mjs --list

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import {
	buildFixture,
	buildLoadSimulationData,
	DEFAULT_CUTOFF,
	DEFAULT_LOOKBACK_DAYS,
	DEFAULT_SITE_URL,
	FIXTURE_NAMES,
} from "./alerts-fixtures.mjs";
import { loadAlertsModules } from "./alerts-loader.mjs";

const SEND_INTERVAL_MS = 200; // Mirrors src/lib/alerts/runDigest.ts
const RUN_BUDGET_MS = 9 * 60_000; // Mirrors src/lib/alerts/runDigest.ts
const WORKER_SUBREQUEST_LIMIT = 1000; // Conservative application budget. Check the account limit before rollout.

export function sinceDayForCutoff(cutoffIso) {
	// Monday (1) digests cover since Thursday; Thursday (4) and other days default to Monday.
	return new Date(Date.parse(cutoffIso)).getUTCDay() === 1 ? "Thursday" : "Monday";
}

function microseconds(iso) {
	const extra = String(iso ?? "").match(/\.\d{3}(\d{1,3})/)?.[1] ?? "";
	return Date.parse(iso) * 1000 + Number(extra.padEnd(3, "0"));
}

function isAbsoluteHttpUrl(url) {
	return typeof url === "string" && /^https?:\/\//i.test(url.trim());
}

export function createFakeSender({ delayMs = 0 } = {}) {
	const sent = [];
	const recipientCounts = new Map();
	let nextSeq = 1;

	return {
		async send(message) {
			if (delayMs > 0) {
				await new Promise((resolve) => setTimeout(resolve, delayMs));
			}
			const messageId = `fake-msg-${String(nextSeq++).padStart(6, "0")}`;
			const count = (recipientCounts.get(message.to) ?? 0) + 1;
			recipientCounts.set(message.to, count);
			sent.push({
				messageId,
				to: message.to,
				subject: message.subject,
				htmlBytes: Buffer.byteLength(message.html, "utf8"),
				textBytes: Buffer.byteLength(message.text, "utf8"),
				hasOneClickHeader: message.headers?.["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click",
			});
			return { ok: true, messageId };
		},
		stats() {
			const duplicates = [...recipientCounts.values()].filter((c) => c > 1).length;
			return {
				count: sent.length,
				uniqueRecipients: recipientCounts.size,
				duplicateRecipients: duplicates,
				totalHtmlBytes: sent.reduce((sum, item) => sum + item.htmlBytes, 0),
				totalTextBytes: sent.reduce((sum, item) => sum + item.textBytes, 0),
				sent,
			};
		},
	};
}

function syntheticUrls(siteUrl, key) {
	const root = siteUrl.replace(/\/+$/, "");
	return {
		manageUrl: `${root}/alerts/manage?t=preview.${key}`,
		unsubscribePageUrl: `${root}/alerts/unsubscribe?t=preview.${key}`,
		oneClickUrl: `${root}/api/alerts/unsubscribe?t=preview.${key}`,
	};
}

export function renderFixturePreview(fixture, alertsMod, opts = {}) {
	const siteUrl = (opts.siteUrl ?? DEFAULT_SITE_URL).replace(/\/+$/, "");
	const since = opts.since ?? sinceDayForCutoff(fixture.cutoffIso);
	const jobById = new Map(fixture.jobs.map((job) => [job.job_id, job]));

	const { digest, excluded } = alertsMod.digestModule.buildDigestReport(fixture.alerts, fixture.jobs, siteUrl);
	const skippedReasons = [];
	if (excluded) {
		for (const [reason, count] of Object.entries(excluded)) {
			if (count > 0) skippedReasons.push(`excluded_${reason}:${count}`);
		}
	}

	const earliestCutoff = fixture.alerts.length
		? Math.min(...fixture.alerts.map((a) => microseconds(a.last_cutoff_at)))
		: Infinity;
	const preCutoffExcluded = fixture.jobs.filter((job) => microseconds(job.first_seen_at) <= earliestCutoff).length;
	if (preCutoffExcluded > 0) {
		skippedReasons.push(`pre_cutoff_excluded:${preCutoffExcluded}`);
	}

	const sectionLabels = new Set(digest.sections.map((section) => section.label));
	const sectionUrls = new Set(digest.sections.map((section) => section.pageUrl));
	const claimedSoFar = new Set();
	for (const alert of fixture.alerts) {
		const expectedPageUrl = typeof alertsMod.pageUrl === "function" ? alertsMod.pageUrl(siteUrl, alert.kind, alert.value) : null;
		const hasSection =
			sectionLabels.has(alert.label) ||
			(alert.kind === "all" && sectionLabels.has("Other new jobs")) ||
			(expectedPageUrl !== null && sectionUrls.has(expectedPageUrl));
		if (hasSection) {
			const cutoff = microseconds(alert.last_cutoff_at);
			for (const job of fixture.jobs) {
				if (microseconds(job.first_seen_at) > cutoff && alertsMod.matchesAlert(alert, job)) {
					claimedSoFar.add(job.job_id);
				}
			}
			continue;
		}
		const cutoff = microseconds(alert.last_cutoff_at);
		const rawMatches = fixture.jobs.filter(
			(job) => microseconds(job.first_seen_at) > cutoff && alertsMod.matchesAlert(alert, job),
		);
		const unclaimedMatches = rawMatches.filter((job) => !claimedSoFar.has(job.job_id));
		if (rawMatches.length > 0 && unclaimedMatches.length === 0) {
			skippedReasons.push(`overlap_starved:${alert.label}:${rawMatches.length}`);
		} else {
			skippedReasons.push(`no_matches_for_alert:${alert.label}`);
		}
	}

	if (digest.total === 0) {
		skippedReasons.push("no_matching_jobs_after_cutoff");
	}

	const featuredJobs = digest.sections.flatMap((section) => section.jobs);
	const featuredJobIds = featuredJobs.map((job) => job.job_id);
	const featuredEmployers = featuredJobs.map((job) => job.org ?? "Unknown");
	const uniqueFeaturedEmployers = [...new Set(featuredEmployers)];
	const missingOrUnsafeUrls = featuredJobs.filter((job) => !isAbsoluteHttpUrl(job.url)).length;
	const nullPostingDates = fixture.jobs.filter((job) => !job.job_posting_date).length;
	if (missingOrUnsafeUrls > 0) {
		skippedReasons.push(`featured_non_http_url:${missingOrUnsafeUrls}`);
	}

	let email = null;
	if (digest.total > 0) {
		const urls = syntheticUrls(siteUrl, fixture.name);
		email = alertsMod.digestEmail({
			to: fixture.recipient,
			digest,
			date: new Date(fixture.cutoffIso),
			since,
			labels: fixture.alerts.map((alert) => alert.label),
			...urls,
		});
	}

	const jobPostingDates = featuredJobs
		.map((job) => jobById.get(job.job_id)?.job_posting_date ?? null)
		.filter(Boolean);

	const summary = {
		fixture: fixture.name,
		description: fixture.description,
		cutoff: fixture.cutoffIso,
		since,
		siteUrl,
		recipient: fixture.recipient,
		inputJobCount: fixture.jobs.length,
		preCutoffExcluded,
		nullPostingDates,
		alerts: fixture.alerts,
		totalMatches: digest.total,
		shownCount: digest.shown,
		skipped: digest.total === 0,
		skippedReasons,
		excluded,
		subject: email?.subject ?? "",
		featuredJobIds,
		featuredEmployers: uniqueFeaturedEmployers,
		uniqueFeaturedEmployerCount: uniqueFeaturedEmployers.length,
		featuredPostingDateSample: [...new Set(jobPostingDates)].sort().reverse(),
		missingOrUnsafeUrls,
		sections: digest.sections.map((section) => ({
			label: section.label,
			pageUrl: section.pageUrl,
			total: section.total,
			shown: section.jobs.length,
			featuredJobIds: section.jobs.map((job) => job.job_id),
			uniqueEmployers: [...new Set(section.jobs.map((job) => job.org ?? "Unknown"))].length,
		})),
		headers: email?.headers ?? {},
		expectedNotes: fixture.expectedNotes ?? [],
	};

	return { summary, digest, email };
}

function percentile(sorted, p) {
	if (!sorted.length) return 0;
	const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
	return sorted[idx];
}

export async function runLoadSimulation(alertsMod, opts = {}) {
	const subscriberCount = opts.subscribers ?? 100;
	const jobCount = opts.jobs ?? 330;
	const cutoffIso = opts.cutoffIso ?? DEFAULT_CUTOFF;
	const lookbackDays = opts.lookbackDays ?? DEFAULT_LOOKBACK_DAYS;
	const seed = opts.seed ?? 42;
	const sendDelayMs = opts.sendDelayMs ?? 0;
	const siteUrl = (opts.siteUrl ?? DEFAULT_SITE_URL).replace(/\/+$/, "");
	const since = opts.since ?? sinceDayForCutoff(cutoffIso);

	const data = buildLoadSimulationData({ subscriberCount, jobCount, cutoffIso, lookbackDays, seed });
	const sender = createFakeSender({ delayMs: sendDelayMs });
	const memBefore = process.memoryUsage();
	const start = performance.now();

	const perSubscriberMs = [];
	let skipped = 0;
	let totalMatched = 0;
	let totalShown = 0;

	for (const sub of data.subscribers) {
		const t0 = performance.now();
		const digest = alertsMod.buildDigest(sub.alerts, data.jobs, siteUrl);
		if (digest.total === 0) {
			skipped++;
		} else {
			totalMatched += digest.total;
			totalShown += digest.shown;
			const urls = syntheticUrls(siteUrl, sub.subscriberId);
			const message = alertsMod.digestEmail({
				to: sub.email,
				digest,
				date: new Date(data.cutoffIso),
				since,
				labels: sub.alerts.map((alert) => alert.label),
				...urls,
			});
			await sender.send(message);
		}
		perSubscriberMs.push(performance.now() - t0);
	}

	const wallMs = performance.now() - start;
	const memAfter = process.memoryUsage();
	const sendStats = sender.stats();
	const sorted = [...perSubscriberMs].sort((a, b) => a - b);

	const pacingDelayTotalMs = sendStats.count > 1 ? (sendStats.count - 1) * SEND_INTERVAL_MS : 0;
	const projectedWallMsAt200ms = wallMs - sendStats.count * sendDelayMs + pacingDelayTotalMs;
	const budgetHeadroomPct = Number((((RUN_BUDGET_MS - projectedWallMsAt200ms) / RUN_BUDGET_MS) * 100).toFixed(1));
	const estimatedSubrequests =
		2 + // startRun + minCutoff
		1 + Math.floor(jobCount / 1000) + // fetchJobs paged by 1000
		1 + Math.ceil(subscriberCount / 25) + // claimDeliveries batches of 25
		subscriberCount + // finishDelivery per subscriber
		2 * sendStats.count + // final consent check and EMAIL.send per non-skipped subscriber
		1; // finishRun

	return {
		mode: "offline-fake-sender",
		cutoff: cutoffIso,
		since,
		seed,
		subscriberCount,
		jobCount,
		sendDelayMs,
		attemptedSends: sendStats.count,
		skipped,
		uniqueRecipients: sendStats.uniqueRecipients,
		duplicateRecipients: sendStats.duplicateRecipients,
		totalMatchedJobs: totalMatched,
		totalShownJobs: totalShown,
		totalHtmlBytes: sendStats.totalHtmlBytes,
		totalTextBytes: sendStats.totalTextBytes,
		wallMs: Number(wallMs.toFixed(2)),
		avgSubscriberMs: Number((perSubscriberMs.reduce((a, b) => a + b, 0) / Math.max(1, subscriberCount)).toFixed(3)),
		p50SubscriberMs: Number(percentile(sorted, 50).toFixed(3)),
		p95SubscriberMs: Number(percentile(sorted, 95).toFixed(3)),
		maxSubscriberMs: Number((sorted.at(-1) ?? 0).toFixed(3)),
		projectedWallMsAt200ms: Number(projectedWallMsAt200ms.toFixed(1)),
		workerBudgetMs: RUN_BUDGET_MS,
		withinWorkerBudget: projectedWallMsAt200ms <= RUN_BUDGET_MS,
		budgetHeadroomPct,
		estimatedSubrequests,
		workerSubrequestLimit: WORKER_SUBREQUEST_LIMIT,
		withinSubrequestLimit: estimatedSubrequests <= WORKER_SUBREQUEST_LIMIT,
		heapDeltaBytes: memAfter.heapUsed - memBefore.heapUsed,
		rssDeltaBytes: memAfter.rss - memBefore.rss,
	};
}

export function writePreviewArtifacts(outDir, renderedPreviews, loadSimulation) {
	mkdirSync(outDir, { recursive: true });
	const filesWritten = [];

	for (const item of renderedPreviews) {
		const base = item.summary.fixture;
		const jsonPath = path.join(outDir, `${base}.json`);
		writeFileSync(jsonPath, JSON.stringify(item.summary, null, 2) + "\n", "utf8");
		filesWritten.push(jsonPath);

		if (item.email) {
			const htmlPath = path.join(outDir, `${base}.html`);
			const textPath = path.join(outDir, `${base}.txt`);
			writeFileSync(htmlPath, item.email.html, "utf8");
			writeFileSync(textPath, item.email.text + "\n", "utf8");
			filesWritten.push(htmlPath, textPath);
		}
	}

	if (loadSimulation) {
		const simPath = path.join(outDir, "load-simulation.json");
		writeFileSync(simPath, JSON.stringify(loadSimulation, null, 2) + "\n", "utf8");
		filesWritten.push(simPath);
	}

	const manifestPath = path.join(outDir, "manifest.json");
	const manifest = {
		generatedAt: "offline-synthetic",
		mode: "fake-sender-only",
		fixtureCount: renderedPreviews.length,
		fixtures: renderedPreviews.map(({ summary }) => ({
			fixture: summary.fixture,
			cutoff: summary.cutoff,
			totalMatches: summary.totalMatches,
			shownCount: summary.shownCount,
			skipped: summary.skipped,
			skippedReasons: summary.skippedReasons,
			uniqueFeaturedEmployerCount: summary.uniqueFeaturedEmployerCount,
			subject: summary.subject,
			featuredJobIds: summary.featuredJobIds,
		})),
		loadSimulation: loadSimulation ?? null,
	};
	writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
	filesWritten.push(manifestPath);

	return filesWritten;
}

export function parsePreviewArgs(argv) {
	const args = {
		fixtures: [],
		cutoffIso: DEFAULT_CUTOFF,
		lookbackDays: DEFAULT_LOOKBACK_DAYS,
		since: undefined,
		siteUrl: DEFAULT_SITE_URL,
		shuffle: false,
		seed: 42,
		outDir: ".alerts-preview",
		write: true,
		list: false,
		json: false,
		simulateLoad: false,
		subscribers: 100,
		jobs: 330,
		sendDelayMs: 0,
		help: false,
	};

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		const next = () => {
			if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
			return argv[++i];
		};
		switch (arg) {
			case "--fixture":
			case "-f":
				args.fixtures.push(...next().split(",").map((s) => s.trim()).filter(Boolean));
				break;
			case "--cutoff":
				args.cutoffIso = next();
				if (Number.isNaN(Date.parse(args.cutoffIso))) throw new Error(`Invalid --cutoff ISO timestamp: ${args.cutoffIso}`);
				break;
			case "--lookback-days":
				args.lookbackDays = Number(next());
				if (!Number.isFinite(args.lookbackDays) || args.lookbackDays <= 0) throw new Error("--lookback-days must be > 0");
				break;
			case "--since": {
				const value = next();
				if (value !== "Monday" && value !== "Thursday") throw new Error("--since must be Monday or Thursday");
				args.since = value;
				break;
			}
			case "--site-url":
				args.siteUrl = next();
				break;
			case "--shuffle":
				args.shuffle = true;
				break;
			case "--seed":
				args.seed = Number(next());
				if (!Number.isInteger(args.seed)) throw new Error("--seed must be an integer");
				break;
			case "--out":
				args.outDir = next();
				break;
			case "--no-write":
				args.write = false;
				break;
			case "--list":
				args.list = true;
				break;
			case "--json":
				args.json = true;
				break;
			case "--simulate-load":
				args.simulateLoad = true;
				break;
			case "--subscribers":
				args.subscribers = Number(next());
				if (!Number.isInteger(args.subscribers) || args.subscribers < 1) throw new Error("--subscribers must be >= 1");
				break;
			case "--jobs":
				args.jobs = Number(next());
				if (!Number.isInteger(args.jobs) || args.jobs < 0) throw new Error("--jobs must be >= 0");
				break;
			case "--send-delay-ms":
				args.sendDelayMs = Number(next());
				if (!Number.isFinite(args.sendDelayMs) || args.sendDelayMs < 0) throw new Error("--send-delay-ms must be >= 0");
				break;
			case "--help":
			case "-h":
				args.help = true;
				break;
			default:
				throw new Error(`Unknown option: ${arg}`);
		}
	}

	if (!args.fixtures.length || args.fixtures.includes("all")) {
		args.fixtures = [...FIXTURE_NAMES];
	}
	return args;
}

function formatHelp() {
	return [
		"Offline email alerts preview & load simulation (fake sender only, zero network/DB).",
		"",
		"Usage:",
		"  node scripts/alerts-preview.mjs [options]",
		"",
		"Options:",
		"  --fixture, -f <name|all>  Fixture name (repeatable or comma-separated). Default: all",
		"  --list                    List available synthetic fixtures and exit",
		`  --cutoff <iso>            Fixed cutoff timestamp. Default: ${DEFAULT_CUTOFF}`,
		`  --lookback-days <n>       Default prior cutoff window in days. Default: ${DEFAULT_LOOKBACK_DAYS}`,
		"  --since Monday|Thursday   Override heading window label",
		"  --site-url <url>          Base URL used in links",
		"  --shuffle                 Deterministically shuffle job input order",
		"  --seed <int>              Seed for shuffling / load sim. Default: 42",
		"  --out <dir>               Output directory. Default: .alerts-preview",
		"  --no-write                Do not write files; print summary only",
		"  --simulate-load           Run timed fake-sender load simulation",
		"  --subscribers <n>         Load sim subscriber count. Default: 100",
		"  --jobs <n>                Load sim job count. Default: 330",
		"  --send-delay-ms <n>       Optional per-send fake delay (ms). Default: 0",
		"  --json                    Print machine-readable JSON summary",
	].join("\n");
}

function printHumanSummary(renderedPreviews, loadSimulation, filesWritten, outDir) {
	for (const { summary } of renderedPreviews) {
		const status = summary.skipped ? "SKIP" : "RENDER";
		console.log(`[${status}] ${summary.fixture} — total=${summary.totalMatches}, shown=${summary.shownCount}, employers=${summary.uniqueFeaturedEmployerCount}`);
		if (summary.subject) console.log(`  subject: ${summary.subject}`);
		console.log(`  featuredJobIds: ${summary.featuredJobIds.join(", ") || "(none)"}`);
		if (summary.skippedReasons.length) console.log(`  reasons: ${summary.skippedReasons.join(", ")}`);

	}
	if (loadSimulation) {
		console.log(
			`\n[LOAD-SIM] subscribers=${loadSimulation.subscriberCount}, jobs=${loadSimulation.jobCount}, ` +
				`sent=${loadSimulation.attemptedSends}, skipped=${loadSimulation.skipped}, duplicates=${loadSimulation.duplicateRecipients}`,
		);
		console.log(
			`  wall=${loadSimulation.wallMs}ms (avg=${loadSimulation.avgSubscriberMs}ms, p50=${loadSimulation.p50SubscriberMs}ms, p95=${loadSimulation.p95SubscriberMs}ms)`,
		);
		console.log(
			`  projected@200ms=${loadSimulation.projectedWallMsAt200ms}ms / ${loadSimulation.workerBudgetMs}ms ` +
				`(headroom ${loadSimulation.budgetHeadroomPct}%, withinBudget=${loadSimulation.withinWorkerBudget})`,
		);
		console.log(
			`  estSubrequests=${loadSimulation.estimatedSubrequests} / ${loadSimulation.workerSubrequestLimit} ` +
				`(withinLimit=${loadSimulation.withinSubrequestLimit})`,
		);
	}
	if (filesWritten.length) {
		console.log(`\nWrote ${filesWritten.length} preview file(s) to ${outDir}`);
	} else {
		console.log("\nNo files written (--no-write).");
	}
}

async function main(argv = process.argv.slice(2)) {
	const args = parsePreviewArgs(argv);
	if (args.help) {
		console.log(formatHelp());
		return;
	}
	if (args.list) {
		if (args.json) {
			console.log(JSON.stringify({ fixtures: FIXTURE_NAMES }, null, 2));
		} else {
			console.log("Available fixtures:");
			for (const name of FIXTURE_NAMES) console.log(`  - ${name}`);
		}
		return;
	}

	const alertsMod = await loadAlertsModules();
	const renderedPreviews = args.fixtures.map((name) => {
		const fixture = buildFixture(name, {
			cutoffIso: args.cutoffIso,
			lookbackDays: args.lookbackDays,
			shuffle: args.shuffle,
			seed: args.seed,
		});
		return renderFixturePreview(fixture, alertsMod, {
			siteUrl: args.siteUrl,
			since: args.since,
		});
	});

	const loadSimulation = args.simulateLoad
		? await runLoadSimulation(alertsMod, {
				subscribers: args.subscribers,
				jobs: args.jobs,
				cutoffIso: args.cutoffIso,
				lookbackDays: args.lookbackDays,
				seed: args.seed,
				sendDelayMs: args.sendDelayMs,
				siteUrl: args.siteUrl,
				since: args.since,
			})
		: null;

	const filesWritten = args.write
		? writePreviewArtifacts(path.resolve(args.outDir), renderedPreviews, loadSimulation)
		: [];

	if (args.json) {
		console.log(
			JSON.stringify(
				{
					mode: "offline-synthetic-fake-sender",
					cutoff: args.cutoffIso,
					fixtures: renderedPreviews.map((item) => item.summary),
					loadSimulation,
					filesWritten,
				},
				null,
				2,
			),
		);
		return;
	}

	printHumanSummary(renderedPreviews, loadSimulation, filesWritten, args.outDir);
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
	main().catch((err) => {
		console.error(`alerts-preview failed: ${err.message}`);
		process.exit(1);
	});
}
