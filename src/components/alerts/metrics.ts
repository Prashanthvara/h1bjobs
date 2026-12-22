import type { AlertResolution } from "@/lib/alerts/homeTarget";
import type { AlertKind } from "@/lib/alerts/types";

export type AlertMetricEvent = "open" | "submit";
export type AlertMetricKind = AlertKind | "unsupported";

export function metricKindFor(resolution: AlertResolution): AlertMetricKind {
	if (resolution.status === "exact") return resolution.target.kind;
	if (resolution.status === "choose" && resolution.alternatives.length > 0) {
		const kinds = new Set(resolution.alternatives.map((alternative) => alternative.kind));
		if (kinds.size === 1) return resolution.alternatives[0].kind;
	}
	return "unsupported";
}

/**
 * Posts anonymous aggregate counts ({ event, kind, source }) with no PII, URLs, emails, or search strings.
 * Best-effort: failures must never block signup.
 */
export function sendAlertMetric(event: AlertMetricEvent, kind: AlertMetricKind): void {
	try {
		void fetch("/api/alerts/metrics", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ event, kind, source: window.location.pathname === "/" ? "home" : "landing" }),
			referrerPolicy: "no-referrer",
			keepalive: true,
		}).catch(() => {});
	} catch {
		// Ignore synchronous failures (e.g. restricted browser environments).
	}
}
