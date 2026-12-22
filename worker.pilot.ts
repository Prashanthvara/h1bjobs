import type { ExportedHandler } from "@cloudflare/workers-types";
import worker from "./worker";

declare const Request: typeof import("@cloudflare/workers-types").Request;
declare const Response: typeof import("@cloudflare/workers-types").Response;

// Keep the pilot inaccessible without its own credentials. Email clients must
// still be able to send a signed one-click unsubscribe without a browser login.
export default {
	async fetch(request, env, ctx) {
		const vars = env as Record<string, unknown>;
		const url = new URL(request.url);
		if (vars.ALERTS_DB_SCOPE !== "pilot" || url.origin !== vars.NEXT_PUBLIC_SITE_URL) {
			return new Response(null, { status: 404 });
		}
		const oneClick = request.method === "POST" && url.pathname === "/api/alerts/unsubscribe" && url.searchParams.has("t");
		if (!oneClick) {
			const password = vars.ALERTS_PILOT_PASSWORD;
			if (typeof password !== "string" || password.length < 24) return new Response(null, { status: 503 });
			if (request.headers.get("Authorization") !== "Basic " + btoa("pilot:" + password)) {
				return new Response(null, { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Job alerts pilot"' } });
			}
		}
		const clean = new Request(request);
		clean.headers.delete("Authorization");
		const response = await worker.fetch(clean, env, ctx);
		const result = new Response(response.body, response);
		result.headers.set("X-Robots-Tag", "noindex, nofollow");
		result.headers.set("Cache-Control", "private, no-store");
		return result;
	},
	async scheduled(controller, env) {
		const vars = env as Record<string, unknown>;
		if (vars.ALERTS_DB_SCOPE !== "pilot" || vars.ALERTS_SENDING_ENABLED !== "true") return;
		return worker.scheduled(controller, env);
	},
} satisfies ExportedHandler<CloudflareEnv>;

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./worker";
