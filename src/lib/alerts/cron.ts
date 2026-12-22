import type { ConfirmationDeps } from "@/lib/alerts/actions";
import { drainConfirmations, runDigest, runWatchdog } from "@/lib/alerts/runDigest";
import type { DigestJob } from "@/lib/alerts/types";

export type CronJob = "confirmations" | "purge" | "digest" | "watchdog";

export interface CronDeps extends ConfirmationDeps {
	fetchJobs: (since: string, until: string) => Promise<DigestJob[]>;
	newestFirstSeen: () => Promise<string | null>;
	sleep: (ms: number) => Promise<void>;
}

export function planCron(now: Date): CronJob[] {
	const jobs: CronJob[] = ["confirmations", "purge"];
	const day = now.getUTCDay();
	const hour = now.getUTCHours();
	if (day === 1 || day === 4) {
		if (hour === 11 || hour === 12) jobs.push("digest");
		if (hour === 13) jobs.push("watchdog");
	}
	return jobs;
}

export async function runCron(now: Date, deps: CronDeps): Promise<boolean> {
	let healthy = true;
	for (const job of planCron(now)) {
		try {
			switch (job) {
				case "confirmations": await drainConfirmations(deps); break;
				case "purge": await deps.db.purge({ now }); break;
				case "digest": await runDigest(deps); break;
				case "watchdog": await runWatchdog(deps); break;
			}
		} catch {
			healthy = false;
			console.error(`Alerts cron job failed: ${job}`);
		}
	}
	return healthy;
}
