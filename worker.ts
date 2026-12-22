import type { ExportedHandler } from "@cloudflare/workers-types";
import { cronConfig, dbConfig, rollout } from "@/lib/alerts/config";
import { runCron, type CronDeps } from "@/lib/alerts/cron";
import { createAlertsDb } from "@/lib/alerts/db";
import { handleEmailEvents } from "@/lib/alerts/events";
import { fetchNewJobs, newestFirstSeen } from "@/lib/alerts/jobs";
import { createSender } from "@/lib/alerts/sendEmail";

// https://opennext.js.org/cloudflare/howtos/custom-worker
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore generated at build time
import { default as handler } from "./.open-next/worker.js";

function logCronFailure() {
	console.error("Alerts cron failed");
}

export default {
	fetch: handler.fetch,

	async scheduled(controller, env) {
		const vars = env as Record<string, unknown>;
		console.log(`Alerts cron start, sending enabled: ${vars.ALERTS_SENDING_ENABLED === "true"}`);
		try {
			const cfg = cronConfig(vars);
			const { recipients } = rollout(vars);
			if (cfg.sendingEnabled && (!env.EMAIL || recipients?.length === 0)) throw new Error("Sender unavailable");
			const deps: CronDeps = {
				cfg,
				db: createAlertsDb(cfg),
				send: createSender(env.EMAIL, { replyTo: cfg.replyTo, enabled: cfg.sendingEnabled, recipients }),
				now: () => new Date(),
				fetchJobs: (since, until) => fetchNewJobs(cfg, since, until),
				newestFirstSeen: () => newestFirstSeen(cfg),
				sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
			};
			const scheduled = new Date(controller.scheduledTime);
			const healthy = await runCron(scheduled, deps);
			if (cfg.sendingEnabled) {
				const health = await deps.db.readiness();
				let failing = !healthy || health.version !== 2 || health.overdue > 0 || health.unknown > 0 || health.complaints > 0;
				if ([1, 4].includes(scheduled.getUTCDay()) && scheduled.getUTCHours() === 13) {
					const run = await deps.db.runStatus({ runDate: scheduled.toISOString().slice(0, 10) });
					const latest = await deps.newestFirstSeen();
					failing ||= !run?.completedAt || run.failed > 0 || run.unknown > 0 || !latest ||
						Date.now() - Date.parse(latest) > 30 * 3_600_000;
				}
				if (failing) throw new Error("Alert delivery needs attention");
				// External dead-man check. Missing pings also detect cron or database outages.
				if (typeof vars.ALERTS_HEARTBEAT_URL === "string") {
					const url = new URL(vars.ALERTS_HEARTBEAT_URL);
					if (url.protocol !== "https:" || !(await fetch(url, {
						method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
					})).ok) throw new Error("Heartbeat failed");
				}
			}
		} catch {
			logCronFailure();
		}
	},

	async queue(batch, env) {
		const cfg = dbConfig(env as Record<string, unknown>);
		const db = createAlertsDb(cfg);
		await handleEmailEvents([...batch.messages], db, new Date());
	},
} satisfies ExportedHandler<CloudflareEnv>;

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore generated at build time
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";
