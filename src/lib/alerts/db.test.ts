import { expect, test, vi } from "vitest";
import { createAlertsDbWithClient } from "@/lib/alerts/db";

const iso = "2026-12-17T11:00:00.000Z";
const now = new Date(iso);
const runDate = "2026-12-17";
const target = { kind: "state", value: "in/ohio", label: "Ohio jobs" } as const;
const email = "user@example.com";
const signup = { ...target, email, ip: "192.0.2.1", ipRange: "192.0.2.0/24", now };

function fakeDb(data: unknown) {
	const rpc = vi.fn().mockResolvedValue({ data, error: null });
	return { db: createAlertsDbWithClient({ rpc }), rpc };
}

test("subscribe sends the exact signup arguments without a token and maps the result", async () => {
	const { db, rpc } = fakeDb({
		action: "send", alert_id: "a", subscriber_id: "s", pending_last_hour: 21,
	});
	expect(await db.subscribe(signup)).toEqual({
		action: "send", alertId: "a", subscriberId: "s", pendingLastHour: 21,
	});
	expect(rpc).toHaveBeenCalledWith("alerts_request", {
		p_email: email, p_kind: "state", p_value: "in/ohio", p_label: "Ohio jobs",
		p_resend: false, p_ip: signup.ip, p_ip_range: signup.ipRange, p_now: iso,
	});
});

test("a refused signup retains null IDs and the pending count", async () => {
	const { db } = fakeDb({ action: "none", alert_id: null, subscriber_id: null, pending_last_hour: 4 });
	expect(await db.subscribe(signup)).toEqual({
		action: "none", alertId: null, subscriberId: null, pendingLastHour: 4,
	});
});

test("maps queued confirmations and records the token hash before sending", async () => {
	const { db, rpc } = fakeDb([{ alert_id: "a", email, label: target.label }]);
	expect(await db.dueConfirmations({ limit: 5, now })).toEqual([{ alertId: "a", email, label: target.label }]);
	expect(rpc).toHaveBeenCalledWith("alerts_due_confirmations", { p_limit: 5, p_now: iso });
	rpc.mockResolvedValueOnce({ data: { ok: false }, error: null });
	expect(await db.prepareConfirmation({ alertId: "a", tokenHash: "hash", now })).toBe(false);
	expect(rpc).toHaveBeenCalledWith("alerts_prepare_confirmation", {
		p_alert_id: "a", p_token_hash: "hash", p_now: iso,
	});
});

test.each([{ ok: false }, { ok: true, ...target }])("returns confirmation result %o", async (data) => {
	const { db, rpc } = fakeDb(data);
	expect(await db.confirm({ tokenHash: "hash", reviewHash: "review", now })).toEqual(data);
	expect(rpc).toHaveBeenCalledWith("alerts_activate", { p_token_hash: "hash", p_review_hash: "review", p_now: iso });
});

test("lists and removes subscriber alerts and unsubscribes", async () => {
	const list = { email, status: "active", alerts: [{ id: "a", ...target, status: "pending" }] };
	const { db, rpc } = fakeDb(list);
	expect(await db.manageList({ subscriberId: "s" })).toEqual(list);
	expect(rpc).toHaveBeenCalledWith("alerts_manage_list", { p_subscriber_id: "s" });
	rpc.mockResolvedValue({ data: { ok: true }, error: null });
	expect(await db.removeAlert({ subscriberId: "s", alertId: "a" })).toBe(true);
	expect(rpc).toHaveBeenCalledWith("alerts_remove_alert", { p_subscriber_id: "s", p_alert_id: "a" });
	expect(await db.unsubscribe({ subscriberId: "s", now })).toBe(true);
	expect(rpc).toHaveBeenCalledWith("alerts_unsubscribe", { p_subscriber_id: "s", p_now: iso });
});

test("returns null for unknown subscribers and runs", async () => {
	const { db } = fakeDb(null);
	expect(await db.manageList({ subscriberId: "s" })).toBeNull();
	expect(await db.finishRun({ runId: "r", now })).toBeNull();
	expect(await db.runStatus({ runDate })).toBeNull();
});

test("starts a run and reads the earliest queued cutoff", async () => {
	const { db, rpc } = fakeDb({ run_id: "r", cutoff_at: iso, completed: false });
	expect(await db.startRun({ runDate, now })).toEqual({ runId: "r", cutoffAt: iso, completed: false });
	expect(rpc).toHaveBeenCalledWith("alerts_start_run", { p_run_date: runDate, p_now: iso });
	for (const cutoff of [iso, null]) {
		rpc.mockResolvedValueOnce({ data: { min_cutoff: cutoff }, error: null });
		expect(await db.minCutoff({ runId: "r" })).toBe(cutoff);
	}
	expect(rpc).toHaveBeenCalledWith("alerts_min_cutoff", { p_run_id: "r" });
});

test("maps claimed deliveries and keeps alerts in the SubscriberAlert shape", async () => {
	const { db, rpc } = fakeDb([{
		delivery_id: "d", subscriber_id: "s", email, alerts: [{ ...target, last_cutoff_at: iso }],
	}]);
	expect(await db.claimDeliveries({ runId: "r", limit: 25, now })).toEqual([{
		deliveryId: "d", subscriberId: "s", email, alerts: [{ ...target, last_cutoff_at: iso }],
	}]);
	expect(rpc).toHaveBeenCalledWith("alerts_claim_deliveries", { p_run_id: "r", p_limit: 25, p_now: iso });
});

test("passes delivery outcomes and propagates a rejected update", async () => {
	const { db, rpc } = fakeDb({ ok: false });
	expect(await db.finishDelivery({
		deliveryId: "d", status: "sent", jobCount: 3, messageId: "m", error: null, now,
	})).toBe(false);
	expect(rpc).toHaveBeenCalledWith("alerts_finish_delivery", {
		p_delivery_id: "d", p_status: "sent", p_job_count: 3, p_message_id: "m", p_error: null, p_now: iso,
	});
});

test("returns run counts and nullable completion time", async () => {
	const counts = { sent: 3, skipped: 2, failed: 1, unknown: 2 };
	const { db, rpc } = fakeDb({ completed: false, ...counts });
	expect(await db.finishRun({ runId: "r", now })).toEqual({ completed: false, ...counts });
	expect(rpc).toHaveBeenCalledWith("alerts_finish_run", { p_run_id: "r", p_now: iso });
	rpc.mockResolvedValueOnce({ data: { run_id: "r", completed_at: null, ...counts }, error: null });
	expect(await db.runStatus({ runDate })).toEqual({ runId: "r", completedAt: null, ...counts });
	expect(rpc).toHaveBeenCalledWith("alerts_run_status", { p_run_date: runDate });
});

test("records suppression events and maps purge counts", async () => {
	const { db, rpc } = fakeDb({ ok: true });
	expect(await db.recordEvent({ email, type: "complaint", now })).toBeUndefined();
	expect(rpc).toHaveBeenCalledWith("alerts_record_event", { p_email: email, p_type: "complaint", p_now: iso });
	rpc.mockResolvedValueOnce({ data: { alerts: 1, subscribers: 2, rate_limits: 3 }, error: null });
	expect(await db.purge({ now })).toEqual({ alerts: 1, subscribers: 2, rateLimits: 3 });
	expect(rpc).toHaveBeenCalledWith("alerts_purge", { p_now: iso });
});

test("includes the RPC name in database errors", async () => {
	const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "permission denied" } });
	await expect(createAlertsDbWithClient({ rpc }).subscribe(signup))
		.rejects.toThrow("alerts_request: permission denied");
});

test("pilot RPCs never fall back to production, including cleanup and suppression", async () => {
	const rpc = vi.fn().mockResolvedValue({ data: { ok: true }, error: null });
	const db = createAlertsDbWithClient({ rpc }, true);
	await db.subscribe(signup);
	await db.confirm({ tokenHash: "token", reviewHash: "review", now });
	await db.unsubscribe({ subscriberId: "sub", now });
	await db.startRun({ runDate, now });
	await db.recordEvent({ email, type: "bounce", now });
	await db.purge({ now });
	rpc.mockResolvedValueOnce({ data: null, error: { message: "missing" } });
	await expect(db.readiness()).rejects.toThrow("missing");
	expect(rpc.mock.calls.map(([name]) => name)).toEqual([
		"pilot_alerts_request", "pilot_alerts_activate", "pilot_alerts_unsubscribe",
		"pilot_alerts_start_run", "pilot_alerts_record_event", "pilot_alerts_purge", "pilot_alerts_readiness",
	]);
});
