// https://developers.cloudflare.com/email-service/api/send-emails/workers-api/
// https://developers.cloudflare.com/email-service/reference/headers/
import type { EmailMessage, SendResult } from "@/lib/alerts/types";

export interface EmailBinding {
	send(message: unknown): Promise<unknown>;
}

const FROM = { email: "alerts@h1bcapexemptjobs.com", name: "H1B Cap-Exempt Jobs" };
const API_HEADERS = new Set(["from", "to", "cc", "bcc", "subject", "reply-to"]);
// E_INTERNAL_SERVER_ERROR is not retryable: the hand-off may have succeeded, and a resend could duplicate.
const RETRYABLE = new Set([
	"E_DAILY_LIMIT_EXCEEDED", "E_RATE_LIMIT_EXCEEDED",
	"E_EMAIL_SENDING_NOT_READY", "429", "10004",
]);

function sendFailure(cause: unknown): SendResult {
	const err = cause as { code?: string | number; status?: string | number; message?: string } | null;
	const code = String(err?.code ?? "");
	const suppressed = code === "E_RECIPIENT_SUPPRESSED" || code === "10205";
	const retryable = !suppressed && (RETRYABLE.has(code) || String(err?.status) === "429");
	// Provider messages can echo the recipient. Delivery errors are stored in the database.
	const message = err?.message ?? String(cause);
	const error = (code ? `${code}: ${message}` : message).replace(/[^\s<>]+@[^\s<>]+/g, "[redacted]");
	return { ok: false, retryable, suppressed, error };
}

export function createSender(
	binding: EmailBinding | undefined,
	opts: { replyTo: string | null; enabled: boolean; recipients?: string[] | null }
): (msg: EmailMessage) => Promise<SendResult> {
	return async ({ to, subject, html, text, headers }) => {
		if (opts.recipients && !opts.recipients.includes(to.trim().toLowerCase())) {
			return { ok: false, retryable: false, suppressed: false, error: "E_PILOT_RECIPIENT" };
		}
		if (!opts.enabled) {
			return { ok: false, retryable: false, suppressed: false, error: "E_SENDING_DISABLED: sending is disabled" };
		}
		if (!binding) {
			return { ok: false, retryable: false, suppressed: false, error: "email binding missing" };
		}
		const custom = Object.entries(headers ?? {}).filter(([name]) => !API_HEADERS.has(name.toLowerCase()));
		try {
			const result = await binding.send({
				from: FROM, to, subject, html, text,
				...(opts.replyTo !== null && { replyTo: opts.replyTo }),
				...(custom.length > 0 && { headers: Object.fromEntries(custom) }),
			}) as { messageId?: string } | undefined;
			return { ok: true, messageId: result?.messageId ?? null };
		} catch (cause) {
			return sendFailure(cause);
		}
	};
}
