const kinds = new Set(["all", "field", "state", "employer", "field_state", "unsupported"]);

// Directional UI counters only. Server-side lifecycle events are authoritative.
export async function POST(request: Request) {
	if (request.headers.get("origin") !== new URL(request.url).origin ||
		!request.headers.get("content-type")?.startsWith("application/json") ||
		Number(request.headers.get("content-length") ?? 0) > 256) return new Response(null, { status: 400 });
	const body = await request.json().catch(() => null);
	if (!kinds.has(body?.kind) || (body.event !== "open" && body.event !== "submit")) {
		return new Response(null, { status: 400 });
	}
	console.info("alerts.form", body.event, body.kind, body.source === "home" ? "home" : "landing");
	return new Response(null, { status: 204 });
}
