import type { AlertsConfig } from "@/lib/alerts/config";
import type { AlertsDb } from "@/lib/alerts/db";
import { isDisposable, normalizeEmail } from "@/lib/alerts/email";
import { ipRange } from "@/lib/alerts/ip";
import { resolveTarget } from "@/lib/alerts/target";
import { confirmationEmail, founderEmail } from "@/lib/alerts/templates";
import { hashToken, newConfirmToken, verifyManageToken, verifyUnsubscribeToken } from "@/lib/alerts/tokens";
import type { EmailMessage, SendResult } from "@/lib/alerts/types";
import type { LandingPage } from "@/lib/landingPages";

export interface ConfirmationDeps {
	db: AlertsDb;
	send: (message: EmailMessage) => Promise<SendResult>;
	cfg: Omit<AlertsConfig, "turnstileSecret"> & { turnstileSecret?: string };
	now: () => Date;
}

export interface ActionDeps extends ConfirmationDeps {
	waitUntil: (promise: Promise<unknown>) => void;
	verifyTurnstile: (token: string, ip: string) => Promise<boolean | null>;
	recipients?: string[] | null;
	loadPages: () => Promise<LandingPage[]>;
}

type TokenDeps = Pick<ActionDeps, "db" | "now"> & { cfg: Pick<AlertsConfig, "tokenSecret"> };
export type ActionResult = { status: number; json?: unknown; redirect?: string; text?: string; reviewToken?: string };

const accepted = { status: 200, json: { ok: true } };
export const unavailable = { status: 503, json: { ok: false } };
const invalid = { status: 400, json: { ok: false } };
let lastFounderAlertAt = -Infinity;

export async function sendConfirmation(
	alertId: string, email: string, label: string, deps: ConfirmationDeps,
): Promise<void> {
	if (!deps.cfg.sendingEnabled) return;
	const { token, hash } = await newConfirmToken();
	const confirmUrl = `${deps.cfg.siteUrl}/alerts/confirm?t=${token}`;
	const attempt = { alertId, tokenHash: hash };
	if (!await deps.db.prepareConfirmation({ ...attempt, now: deps.now() })) return;
	let outcome: "sent" | "retry" | "failed" | "unknown" = "unknown";
	try {
		const result = await deps.send(confirmationEmail({ to: email, label, confirmUrl }));
		if (result.ok) outcome = "sent";
		else if (result.retryable) outcome = "retry";
		else if (result.suppressed) {
			outcome = "failed";
			await deps.db.recordEvent({ email, type: "bounce", now: deps.now() });
		} else if (result.error.startsWith("E_VALIDATION_ERROR")) outcome = "failed";
	} finally {
		await deps.db.finishConfirmation({ ...attempt, outcome, now: deps.now() });
		console.info("alerts.confirmation", outcome);
	}
}

export async function handleSubscribe(body: unknown, ip: string, deps: ActionDeps): Promise<ActionResult> {
	if (!body || typeof body !== "object" || Array.isArray(body)) return invalid;
	const { email, kind, value = kind === "all" ? "" : undefined, website, turnstileToken, version, resend } = body as Record<string, unknown>;
	if (typeof email !== "string" || typeof value !== "string") return invalid;
	if (version !== undefined && version !== 2) return { status: 409, json: { ok: false } };
	if (kind !== "field_state" && kind !== "all" && kind !== "field" && kind !== "state" && kind !== "employer") return invalid;

	if (website) return accepted;
	if (typeof turnstileToken !== "string" || !turnstileToken) return { status: 422, json: { ok: false } };
	const address = normalizeEmail(email);
	if (!address || isDisposable(address)) return accepted;
	if (deps.recipients && !deps.recipients.includes(address)) return accepted;

	try {
		const verified = await deps.verifyTurnstile(turnstileToken, ip);
		if (verified === null) return unavailable;
		if (!verified) return { status: 422, json: { ok: false } };
		const target = resolveTarget(kind, value, kind === "all" ? [] : await deps.loadPages());
		if (!target) return { status: 409, json: { ok: false } };

		const now = deps.now();
		const { action, alertId, pendingLastHour } = await deps.db.subscribe({
			...target, resend: resend === true, email: address, ip, ipRange: ipRange(ip), now,
		});
		console.info("alerts.request", kind, action);
		if (!deps.cfg.sendingEnabled) return accepted;
		if (action === "send" && alertId) {
			deps.waitUntil(sendConfirmation(alertId, address, target.label, deps).catch(() => {
				console.error("Alert confirmation processing failed");
			}));
		}

		// The RPC reports site-wide volume even for a queued or refused request.
		const to = deps.cfg.founderEmail;
		if (to && pendingLastHour > 20 && now.getTime() - lastFounderAlertAt >= 3600000) {
			lastFounderAlertAt = now.getTime();
			deps.waitUntil(deps.send(founderEmail({
				to, subject: "High job alert signup volume",
				lines: [`${pendingLastHour} signups from the past hour are awaiting confirmation.`],
			})));
		}
	} catch {
		// Infrastructure failures are retryable without revealing address-specific decisions.
		console.error("Could not process an alert signup");
		return unavailable;
	}
	return accepted;
}

// Never include provider errors or addresses in the public response.
export async function guardSubscribe(run: () => Promise<ActionResult>): Promise<ActionResult> {
	try {
		return await run();
	} catch {
		console.error("Alert signup could not be processed");
		return unavailable;
	}
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleConfirm(token: string, deps: Pick<TokenDeps, "db" | "now">): Promise<ActionResult> {
	try {
		const review = await newConfirmToken();
		const result = await deps.db.confirm({ tokenHash: await hashToken(token), reviewHash: review.hash, now: deps.now() });
		const query = result.ok ? "done=1" : "expired=1";
		if (result.ok) console.info("alerts.confirmed", result.kind);
		return { status: 303, redirect: `/alerts/confirm?${query}`, reviewToken: result.ok ? review.token : undefined };
	} catch {
		console.error("Could not confirm an alert");
		return { status: 303, redirect: "/alerts/confirm?error=1" };
	}
}

export async function handleUnsubscribe(
	token: string, form: URLSearchParams, deps: TokenDeps,
): Promise<ActionResult> {
	if (form.get("List-Unsubscribe") === "One-Click") {
		const subscriberId = await verifyUnsubscribeToken(token, deps.cfg.tokenSecret);
		if (subscriberId) await deps.db.unsubscribe({ subscriberId, now: deps.now() });
		return { status: 200, text: "Unsubscribed" };
	}
	try {
		const subscriberId = await verifyUnsubscribeToken(token, deps.cfg.tokenSecret);
		if (subscriberId) await deps.db.unsubscribe({ subscriberId, now: deps.now() });
		return { status: 303, redirect: `/alerts/unsubscribe?${subscriberId ? "done" : "expired"}=1` };
	} catch {
		console.error("Could not unsubscribe");
		return { status: 303, redirect: "/alerts/unsubscribe?error=1" };
	}
}

export async function handleManage(token: string, form: URLSearchParams, deps: TokenDeps): Promise<ActionResult> {
	const now = deps.now();
	const subscriberId = await verifyManageToken(token, deps.cfg.tokenSecret, Math.floor(now.getTime() / 1000));
	if (!subscriberId) return { status: 303, redirect: "/alerts/manage?expired=1" };

	const action = form.get("action");
	const alertId = form.get("alert");
	if (!(action === "unsubscribe" || (action === "remove" && alertId && UUID.test(alertId)))) return invalid;
	try {
		if (action === "remove" && alertId) await deps.db.removeAlert({ subscriberId, alertId });
		else await deps.db.unsubscribe({ subscriberId, now });
	} catch {
		console.error("Could not update alerts");
		return { status: 303, redirect: `/alerts/manage?t=${encodeURIComponent(token)}&error=1` };
	}
	return { status: 303, redirect: `/alerts/manage?t=${encodeURIComponent(token)}&done=1` };
}

export async function readAlertForm(request: Request): Promise<URLSearchParams> {
	const form = new URLSearchParams();
	try {
		if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) {
			return new URLSearchParams(await request.text());
		}
		for (const [key, value] of await request.formData()) {
			if (typeof value === "string") form.append(key, value);
		}
	} catch {
		// A malformed body behaves like an empty form, which every handler treats as an invalid link.
	}
	return form;
}

export function actionResponse(result: ActionResult, siteUrl: string): Response {
	const { status, redirect, text, json } = result;
	if (redirect) {
		const headers = new Headers({ Location: new URL(redirect, siteUrl).href, "Cache-Control": "no-store" });
		if (result.reviewToken) headers.set("Set-Cookie",
			`__Host-alert-review=${result.reviewToken}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
		return new Response(null, { status, headers });
	}
	if (text !== undefined) return new Response(text, { status });
	return Response.json(json, { status });
}
