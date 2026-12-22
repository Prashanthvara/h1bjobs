import { getCloudflareContext } from "@opennextjs/cloudflare";
import { actionResponse, guardSubscribe, handleSubscribe, unavailable } from "@/lib/alerts/actions";
import { alertsConfig, rollout } from "@/lib/alerts/config";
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

let cached: { pages: ReturnType<typeof getLandingPages>; until: number } | undefined;

async function loadPages() {
	if (cached && Date.now() < cached.until) return cached.pages;
	const { rows, error } = await fetchRecentLandingJobs();
	if (error !== null) throw new Error(error);
	cached = { pages: getLandingPages(rows), until: Date.now() + 5 * 60_000 };
	return cached.pages;
}

export async function POST(request: Request) {
	const result = await guardSubscribe(async () => {
		const { env, ctx } = await getCloudflareContext({ async: true });
		const gate = rollout(env as Record<string, unknown>);
		if (!gate.open || gate.recipients?.length === 0) return unavailable;
		const cfg = alertsConfig(env as Record<string, unknown>);
		if (!cfg.sendingEnabled || !env.EMAIL) return unavailable;
		const hostname = new URL(cfg.siteUrl).hostname.replace(/^www\./, "");
		const ip = request.headers.get("CF-Connecting-IP") || "unknown";
		const body = await request.json().catch(() => null);
		return handleSubscribe(body, ip, {
			cfg, recipients: gate.recipients,
			db: createAlertsDb(cfg),
			send: createSender(env.EMAIL, { replyTo: cfg.replyTo, enabled: cfg.sendingEnabled, recipients: gate.recipients }),
			now: () => new Date(),
			waitUntil: (promise) => ctx.waitUntil(promise),
			verifyTurnstile: (token, ip) => verifyTurnstile({
				token, ip, secret: cfg.turnstileSecret, hostnames: [hostname, `www.${hostname}`], action: "alert-signup",
			}),
			loadPages,
		});
	});
	return actionResponse(result, "https://h1bcapexemptjobs.com");
}
