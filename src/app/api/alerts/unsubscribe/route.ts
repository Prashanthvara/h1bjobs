import { getCloudflareContext } from "@opennextjs/cloudflare";
import { actionResponse, handleUnsubscribe, readAlertForm } from "@/lib/alerts/actions";
import { alertsConfig } from "@/lib/alerts/config";
import { createAlertsDb } from "@/lib/alerts/db";

export async function POST(request: Request) {
	const form = await readAlertForm(request);
	const oneClick = form.get("List-Unsubscribe") === "One-Click";
	try {
		const { env } = await getCloudflareContext({ async: true });
		const cfg = alertsConfig(env as Record<string, unknown>);
		const db = createAlertsDb(cfg.supabaseUrl, cfg.serviceKey);
		const token = new URL(request.url).searchParams.get("t") || form.get("t") || "";
		const result = await handleUnsubscribe(token, form, { db, cfg, now: () => new Date() });
		return actionResponse(result, cfg.siteUrl);
	} catch (error) {
		// One-click clients treat a 5xx as "retry later", which is the right answer to an outage.
		if (oneClick) throw error;
		console.error("Alert request failed");
		return Response.redirect(new URL("/alerts/unsubscribe?error=1", request.url), 303);
	}
}
