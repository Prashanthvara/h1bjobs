import { getCloudflareContext } from "@opennextjs/cloudflare";
import { actionResponse, handleUnsubscribe, readAlertForm } from "@/lib/alerts/actions";
import { linkConfig } from "@/lib/alerts/config";
import { createAlertsDb } from "@/lib/alerts/db";

export async function POST(request: Request) {
	const form = await readAlertForm(request);
	const oneClick = form.get("List-Unsubscribe") === "One-Click";
	try {
		const { env } = await getCloudflareContext({ async: true });
		const cfg = linkConfig(env as Record<string, unknown>);
		const db = createAlertsDb(cfg);
		const token = new URL(request.url).searchParams.get("t") || form.get("t") || "";
		const result = await handleUnsubscribe(token, form, { db, cfg, now: () => new Date() });
		return actionResponse(result, cfg.siteUrl);
	} catch (error) {
		if (oneClick) throw error;
		console.error("Alert request failed");
		return Response.redirect(new URL("/alerts/unsubscribe?error=1", request.url), 303);
	}
}
