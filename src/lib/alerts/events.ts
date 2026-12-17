import type { AlertsDb } from "@/lib/alerts/db";

interface QueueMessage {
	body: unknown;
	ack(): void;
	retry(): void;
}

// https://developers.cloudflare.com/email-service/reference/event-subscriptions/
function suppressionEvent(body: unknown) {
	const event = body as { type?: unknown; payload?: { recipient?: unknown; } } | null;
	const email = event?.payload?.recipient;
	if (typeof event?.type === "string" && typeof email === "string" && email.trim()) {
		if (event.type === "cf.email.sending.message.complained") return { email, type: "complaint" } as const;
		if (event.type !== "cf.email.sending.message.bounced") return null;
		// message.bounced is terminal (permanent, or retries exhausted); transient failures are message.deferred.
		return { email, type: "bounce" } as const;
	}
	console.warn("Unrecognized email event shape");
	return null;
}

export async function handleEmailEvents(messages: QueueMessage[], db: AlertsDb, now: Date): Promise<void> {
	for (const message of messages) {
		const event = suppressionEvent(message.body);
		if (event) {
			try {
				await db.recordEvent({ ...event, now });
			} catch {
				message.retry();
				continue;
			}
		}
		message.ack();
	}
}
