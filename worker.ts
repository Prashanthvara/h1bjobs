import type { ExportedHandler } from "@cloudflare/workers-types";
import { alertsConfig } from "@/lib/alerts/config";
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

	async scheduled(controller, env, ctx) {
		const vars = env as Record<string, unknown>;
		console.log(`Alerts cron start, sending enabled: ${vars.ALERTS_SENDING_ENABLED === "true"}`);
		try {
			const cfg = alertsConfig(vars);
			const deps: CronDeps = {
				cfg,
				db: createAlertsDb(cfg.supabaseUrl, cfg.serviceKey),
				send: createSender(env.EMAIL, { replyTo: cfg.replyTo, enabled: cfg.sendingEnabled }),
				now: () => new Date(),
				fetchJobs: (since, until) => fetchNewJobs(cfg, since, until),
				newestFirstSeen: () => newestFirstSeen(cfg),
				sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
			};
			ctx.waitUntil(runCron(new Date(controller.scheduledTime), deps).catch(logCronFailure));
		} catch {
			logCronFailure();
		}
	},

	async queue(batch, env) {
		const cfg = alertsConfig(env as Record<string, unknown>);
		const db = createAlertsDb(cfg.supabaseUrl, cfg.serviceKey);
		await handleEmailEvents([...batch.messages], db, new Date());
	},
} satisfies ExportedHandler<CloudflareEnv>;

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore generated at build time
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";
