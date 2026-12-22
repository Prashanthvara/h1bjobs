import { getCloudflareContext } from "@opennextjs/cloudflare";
import { cookies } from "next/headers";
import { actionResponse, handleConfirm, readAlertForm } from "@/lib/alerts/actions";
import { dbConfig } from "@/lib/alerts/config";
import { createAlertsDb } from "@/lib/alerts/db";
import { hashToken } from "@/lib/alerts/tokens";

export async function POST(request: Request) {
	try {
		const { env } = await getCloudflareContext({ async: true });
		const cfg = dbConfig(env as Record<string, unknown>);
		const db = createAlertsDb(cfg);
		const form = await readAlertForm(request);
		const alertId = form.get("approve");
		if (alertId !== null) {
			if (request.headers.get("Origin") !== new URL(request.url).origin) return new Response(null, { status: 403 });
			const review = (await cookies()).get("__Host-alert-review")?.value;
			const approved = review && /^[0-9a-f-]{36}$/i.test(alertId)
				&& await db.approve(await hashToken(review), alertId, new Date());
			if (approved) console.info("alerts.confirmed", "review");
			return Response.redirect(new URL(approved ? "/alerts/confirm?done=1&added=1" : "/alerts/confirm?expired=1", request.url), 303);
		}
		const result = await handleConfirm(form.get("t") ?? "", { db, now: () => new Date() });
		return actionResponse(result, request.url);
	} catch {
		console.error("Alert request failed");
		return Response.redirect(new URL("/alerts/confirm?error=1", request.url), 303);
	}
}
