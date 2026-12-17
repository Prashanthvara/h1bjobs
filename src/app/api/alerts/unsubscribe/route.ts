import { getCloudflareContext } from "@opennextjs/cloudflare";
import { actionResponse, handleUnsubscribe, readAlertForm } from "@/lib/alerts/actions";
import { alertsConfig } from "@/lib/alerts/config";
import { createAlertsDb } from "@/lib/alerts/db";

export async function POST(request: Request) {
	const { env } = await getCloudflareContext({ async: true });
	const cfg = alertsConfig(env as Record<string, unknown>);
	const db = createAlertsDb(cfg.supabaseUrl, cfg.serviceKey);
	const form = await readAlertForm(request);
	const token = new URL(request.url).searchParams.get("t") || form.get("t") || "";
	const result = await handleUnsubscribe(token, form, { db, cfg, now: () => new Date() });
	return actionResponse(result, cfg.siteUrl);
}
