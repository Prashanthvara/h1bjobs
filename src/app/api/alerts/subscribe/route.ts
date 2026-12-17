import { getCloudflareContext } from "@opennextjs/cloudflare";
import { actionResponse, guardSubscribe, handleSubscribe } from "@/lib/alerts/actions";
import { alertsConfig } from "@/lib/alerts/config";
import { createAlertsDb } from "@/lib/alerts/db";
import { createSender, type EmailBinding } from "@/lib/alerts/sendEmail";
import { verifyTurnstile } from "@/lib/alerts/turnstile";
import { getLandingPages } from "@/lib/landingPages";
import { fetchRecentLandingJobs } from "@/lib/siteData";

declare global {
	interface CloudflareEnv {
		EMAIL?: EmailBinding;
	}
}

export async function POST(request: Request) {
	const result = await guardSubscribe(async () => {
		const { env, ctx } = await getCloudflareContext({ async: true });
		const cfg = alertsConfig(env as Record<string, unknown>);
		const hostname = new URL(cfg.siteUrl).hostname.replace(/^www\./, "");
		const ip = request.headers.get("CF-Connecting-IP") || "unknown";
		const body = await request.json().catch(() => null);
		return handleSubscribe(body, ip, {
			cfg,
			db: createAlertsDb(cfg.supabaseUrl, cfg.serviceKey),
			send: createSender(env.EMAIL, { replyTo: cfg.replyTo, enabled: cfg.sendingEnabled }),
			now: () => new Date(),
			waitUntil: (promise) => ctx.waitUntil(promise),
			verifyTurnstile: (token, ip) => verifyTurnstile({
				token, ip, secret: cfg.turnstileSecret, hostnames: [hostname, `www.${hostname}`], action: "alert-signup",
			}),
			async loadPages() {
				const { rows, error } = await fetchRecentLandingJobs();
				if (error !== null) throw new Error(error);
				return getLandingPages(rows);
			},
		});
	});
	// The result is always JSON here, so the base URL is never used.
	return actionResponse(result, "https://h1bcapexemptjobs.com");
}
