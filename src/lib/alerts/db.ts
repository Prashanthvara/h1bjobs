import { createClient } from "@supabase/supabase-js";
import type { AlertTarget, SubscriberAlert } from "@/lib/alerts/types";

interface RpcClient {
	rpc(name: string, params: object): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

interface RunCounts {
	sent: number;
	skipped: number;
	failed: number;
}

interface ManagedSubscriber {
	email: string;
	status: "active" | "unsubscribed" | "bounced";
	alerts: (AlertTarget & { id: string; status: "active" | "pending" })[];
}

interface ClaimedDelivery {
	deliveryId: string;
	subscriberId: string;
	email: string;
	alerts: (AlertTarget & { lastCutoffAt: string })[];
}

export interface AlertsDb {
	subscribe(a: AlertTarget & { email: string; ip: string; ipRange: string; now: Date }): Promise<{
		action: string;
		alertId: string | null;
		subscriberId: string | null;
		pendingLastHour: number;
	}>;
	markConfirmSent(a: { alertId: string; tokenHash: string; now: Date }): Promise<boolean>;
	dueConfirmations(a: { limit: number; now: Date }): Promise<{ alertId: string; email: string; label: string }[]>;
	confirm(a: { tokenHash: string; now: Date }): Promise<{ ok: false } | ({ ok: true } & AlertTarget)>;
	manageList(a: { subscriberId: string }): Promise<ManagedSubscriber | null>;
	removeAlert(a: { subscriberId: string; alertId: string }): Promise<boolean>;
	unsubscribe(a: { subscriberId: string; now: Date }): Promise<boolean>;
	startRun(a: { runDate: string; now: Date }): Promise<{ runId: string; cutoffAt: string; completed: boolean }>;
	claimDeliveries(a: { runId: string; limit: number; now: Date }): Promise<ClaimedDelivery[]>;
	finishDelivery(a: {
		deliveryId: string;
		status: "sent" | "skipped" | "failed" | "queued";
		jobCount: number;
		messageId: string | null;
		error: string | null;
		now: Date;
	}): Promise<boolean>;
	finishRun(a: { runId: string; now: Date }): Promise<(RunCounts & { completed: boolean }) | null>;
	runStatus(a: { runDate: string }): Promise<(RunCounts & { runId: string; completedAt: string | null }) | null>;
	minCutoff(a: { runId: string }): Promise<string | null>;
	recordEvent(a: { email: string; type: "bounce" | "complaint"; now: Date }): Promise<void>;
	purge(a: { now: Date }): Promise<{ alerts: number; subscribers: number; rateLimits: number }>;
}

export function createAlertsDb(url: string, serviceKey: string): AlertsDb {
	return createAlertsDbWithClient(createClient(url, serviceKey, {
		auth: { persistSession: false, autoRefreshToken: false },
	}));
}

export function createAlertsDbWithClient(client: RpcClient): AlertsDb {
	async function rpc<T>(name: string, params: object): Promise<T> {
		const { data, error } = await client.rpc(name, params);
		if (error) throw new Error(`${name}: ${error.message}`);
		return data as T;
	}

	async function ok(name: string, params: object): Promise<boolean> {
		const result = await rpc<{ ok: boolean }>(name, params);
		return result.ok;
	}

	return {
		async subscribe({ email, kind, value, label, ip, ipRange, now }) {
			const row = await rpc<{
				action: string;
				alert_id: string | null;
				subscriber_id: string | null;
				pending_last_hour: number;
			}>("alerts_subscribe", {
				p_email: email, p_kind: kind, p_value: value, p_label: label,
				p_ip: ip, p_ip_range: ipRange, p_now: now.toISOString(),
			});
			return {
				action: row.action,
				alertId: row.alert_id,
				subscriberId: row.subscriber_id,
				pendingLastHour: row.pending_last_hour,
			};
		},

		markConfirmSent({ alertId, tokenHash, now }) {
			return ok("alerts_mark_confirm_sent", {
				p_alert_id: alertId, p_token_hash: tokenHash, p_now: now.toISOString(),
			});
		},

		async dueConfirmations({ limit, now }) {
			const rows = await rpc<{ alert_id: string; email: string; label: string }[]>(
				"alerts_due_confirmations", { p_limit: limit, p_now: now.toISOString() }
			);
			return rows.map(({ alert_id, email, label }) => ({ alertId: alert_id, email, label }));
		},

		confirm({ tokenHash, now }) {
			return rpc("alerts_confirm", { p_token_hash: tokenHash, p_now: now.toISOString() });
		},

		manageList({ subscriberId }) {
			return rpc("alerts_manage_list", { p_subscriber_id: subscriberId });
		},

		removeAlert({ subscriberId, alertId }) {
			return ok("alerts_remove_alert", { p_subscriber_id: subscriberId, p_alert_id: alertId });
		},

		unsubscribe({ subscriberId, now }) {
			return ok("alerts_unsubscribe", { p_subscriber_id: subscriberId, p_now: now.toISOString() });
		},

		async startRun({ runDate, now }) {
			const row = await rpc<{ run_id: string; cutoff_at: string; completed: boolean }>(
				"alerts_start_run", { p_run_date: runDate, p_now: now.toISOString() }
			);
			return { runId: row.run_id, cutoffAt: row.cutoff_at, completed: row.completed };
		},

		async claimDeliveries({ runId, limit, now }) {
			const rows = await rpc<{
				delivery_id: string;
				subscriber_id: string;
				email: string;
				alerts: SubscriberAlert[];
			}[]>("alerts_claim_deliveries", { p_run_id: runId, p_limit: limit, p_now: now.toISOString() });
			return rows.map((row) => ({
				deliveryId: row.delivery_id,
				subscriberId: row.subscriber_id,
				email: row.email,
				alerts: row.alerts.map(({ last_cutoff_at, ...target }) => ({ ...target, lastCutoffAt: last_cutoff_at })),
			}));
		},

		finishDelivery({ deliveryId, status, jobCount, messageId, error, now }) {
			return ok("alerts_finish_delivery", {
				p_delivery_id: deliveryId, p_status: status, p_job_count: jobCount,
				p_message_id: messageId, p_error: error, p_now: now.toISOString(),
			});
		},

		finishRun({ runId, now }) {
			return rpc("alerts_finish_run", { p_run_id: runId, p_now: now.toISOString() });
		},

		async runStatus({ runDate }) {
			const row = await rpc<(RunCounts & { run_id: string; completed_at: string | null }) | null>(
				"alerts_run_status", { p_run_date: runDate }
			);
			if (!row) return null;
			const { run_id, completed_at, ...counts } = row;
			return { runId: run_id, completedAt: completed_at, ...counts };
		},

		async minCutoff({ runId }) {
			const row = await rpc<{ min_cutoff: string | null }>("alerts_min_cutoff", { p_run_id: runId });
			return row.min_cutoff;
		},

		async recordEvent({ email, type, now }) {
			await rpc("alerts_record_event", { p_email: email, p_type: type, p_now: now.toISOString() });
		},

		async purge({ now }) {
			const row = await rpc<{ alerts: number; subscribers: number; rate_limits: number }>(
				"alerts_purge", { p_now: now.toISOString() }
			);
			return { alerts: row.alerts, subscribers: row.subscribers, rateLimits: row.rate_limits };
		},
	};
}
