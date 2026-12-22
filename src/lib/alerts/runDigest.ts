import { sendConfirmation } from "@/lib/alerts/actions";
import type { CronDeps } from "@/lib/alerts/cron";
import { createDigestBuilder } from "@/lib/alerts/digest";
import { digestEmail, founderEmail } from "@/lib/alerts/templates";
import { signManageToken, signUnsubscribeToken } from "@/lib/alerts/tokens";
import type { DigestJob, EmailMessage, SendResult } from "@/lib/alerts/types";

const SEND_INTERVAL_MS = 200;
const RUN_BUDGET_MS = 9 * 60_000;

async function sendDigest(deps: CronDeps, deliveryId: string, message: EmailMessage, jobCount: number) {
	let result: SendResult;
	try {
		result = await deps.send(message);
	} catch {
		// The provider may have accepted it. Let the claim RPC mark it unknown.
		console.error("Digest send outcome unknown");
		return "unknown";
	}

	const status = result.ok ? "sent" : result.retryable ? "queued" : "failed";
	await deps.db.finishDelivery({
		deliveryId, status, jobCount, now: deps.now(),
		messageId: result.ok ? result.messageId : null, error: result.ok ? null : result.error,
	});
	if (!result.ok && result.suppressed) {
		try {
			await deps.db.recordEvent({ email: message.to, type: "bounce", now: deps.now() });
		} catch {
			console.error("Could not record suppression event");
		}
	}
	return status;
}

async function processDeliveries(deps: CronDeps, runId: string, start: Date, jobs: DigestJob[]) {
	const { cfg, db } = deps;
	const deadline = start.getTime() + RUN_BUDGET_MS;
	const builder = createDigestBuilder(jobs, cfg.siteUrl);
	if (Object.values(builder.excluded).some(Boolean)) console.info("alerts.excluded", builder.excluded);
	const counts = { sent: 0, skipped: 0, failed: 0, unknown: 0 };
	let attempted = false;
	let pending: Awaited<ReturnType<typeof db.claimDeliveries>> = [];
	try {
		while (deps.now().getTime() < deadline) {
			if (!pending.length) {
				pending = await db.claimDeliveries({ runId, limit: 25, now: deps.now() });
				if (!pending.length) return { ...counts, paused: false };
				if (deps.now().getTime() >= deadline) break;
			}

			const { deliveryId, subscriberId, email, alerts } = pending[0];
			let digestTotal = 0;
			let message: EmailMessage;
			try {
				const digest = builder.build(alerts);
				digestTotal = digest.total;
				if (!digest.total) {
					await db.finishDelivery({
						deliveryId, status: "skipped", jobCount: 0, messageId: null, error: null, now: deps.now(),
					});
					pending.shift();
					counts.skipped++;
					continue;
				}

				if (attempted) await deps.sleep(SEND_INTERVAL_MS);
				const nowSec = Math.floor(deps.now().getTime() / 1000);
				const manage = await signManageToken(subscriberId, cfg.tokenSecret, nowSec);
				const unsubscribe = await signUnsubscribeToken(subscriberId, cfg.tokenSecret);
				message = digestEmail({
					to: email, digest, date: start, labels: alerts.map(alert => alert.label),
					manageUrl: `${cfg.siteUrl}/alerts/manage?t=${manage}`,
					unsubscribePageUrl: `${cfg.siteUrl}/alerts/unsubscribe?t=${unsubscribe}`,
					oneClickUrl: `${cfg.siteUrl}/api/alerts/unsubscribe?t=${unsubscribe}`,
					replyTo: cfg.replyTo ?? undefined,
				});
			} catch {
				// Nothing was handed to the provider, so this row can be failed safely.
				console.error("Digest preparation failed for one subscriber");
				pending.shift();
				await db.finishDelivery({
					deliveryId, status: "failed", jobCount: 0, messageId: null, error: "E_DIGEST_PREPARE", now: deps.now(),
				});
				counts.failed++;
				continue;
			}
			if (deps.now().getTime() >= deadline) break;

			if (!await db.canSend(deliveryId)) {
				await db.finishDelivery({
					deliveryId, status: "failed", jobCount: 0, messageId: null, error: "E_CONSENT_CHANGED", now: deps.now(),
				});
				pending.shift();
				counts.failed++;
				continue;
			}
			if (deps.now().getTime() >= deadline) break;
			// Once attempted, this row must never be requeued by batch cleanup.
			pending.shift();
			attempted = true;
			const status = await sendDigest(deps, deliveryId, message, digestTotal);
			if (status === "queued") break;
			counts[status]++;
		}
		return { ...counts, paused: true };
	} finally {
		const released = await Promise.allSettled(pending.map(({ deliveryId }) => db.finishDelivery({
			deliveryId, status: "queued", jobCount: 0, messageId: null, error: null, now: deps.now(),
		})));
		if (released.some(r => r.status === "rejected")) console.error("Could not requeue some unattempted deliveries");
	}
}

export async function runDigest(deps: CronDeps) {
	const { cfg, db } = deps;
	const empty = { sent: 0, skipped: 0, failed: 0, unknown: 0, paused: false };
	if (!cfg.sendingEnabled) {
		console.info("Digest skipped because sending is disabled");
		return empty;
	}

	const start = deps.now();
	const runDate = start.toISOString().slice(0, 10);
	const { runId, cutoffAt, completed } = await db.startRun({ runDate, now: start });
	if (completed) return empty;

	try {
		const cutoff = await db.minCutoff({ runId });
		// Even with no queued alerts, claiming expires stale sends before finishRun.
		const jobs = cutoff ? await deps.fetchJobs(cutoff, cutoffAt) : [];
		return await processDeliveries(deps, runId, start, jobs);
	} finally {
		console.info("alerts.digest", await db.finishRun({ runId, now: deps.now() }));
	}
}

export async function drainConfirmations(deps: CronDeps, limit = 50): Promise<number> {
	if (!deps.cfg.sendingEnabled) {
		console.info("Confirmations skipped because sending is disabled");
		return 0;
	}
	const due = await deps.db.dueConfirmations({ limit, now: deps.now() });
	for (const [index, { alertId, email, label }] of due.entries()) {
		if (index) await deps.sleep(SEND_INTERVAL_MS);
		try {
			await sendConfirmation(alertId, email, label, deps);
		} catch {
			console.error("Confirmation send failed");
		}
	}
	return due.length;
}

export async function runWatchdog(deps: CronDeps): Promise<void> {
	const { cfg, db } = deps;
	if (!cfg.sendingEnabled) return;
	if (!cfg.founderEmail) {
		console.warn("Watchdog skipped because the founder address is unset");
		return;
	}

	const now = deps.now();
	const runDate = now.toISOString().slice(0, 10);
	const run = await db.runStatus({ runDate });
	const newest = await deps.newestFirstSeen();
	const lines: string[] = [];
	if (!run?.completedAt) lines.push(`The digest for ${runDate} has not completed.`);
	if (run) {
		// An unknown delivery may never have arrived, so it counts against the run.
		const bad = run.failed + run.unknown;
		const total = run.sent + bad;
		if (bad > 5 && bad > total * 0.05) {
			lines.push(`${bad} of ${total} digest deliveries failed or have an unknown outcome.`);
		}
	}
	if (!newest) {
		lines.push("No job with a first-seen date was found, so the job feed may be stale.");
	} else if (now.getTime() - Date.parse(newest) > 30 * 3_600_000) {
		lines.push(`The newest job was first seen over 30 hours ago (${newest}).`);
	}
	if (!lines.length) return;

	const result = await deps.send(founderEmail({
		to: cfg.founderEmail, subject: `Job alerts need attention for ${runDate}`, lines,
	}));
	if (!result.ok) console.error("Could not send watchdog notification");
}
