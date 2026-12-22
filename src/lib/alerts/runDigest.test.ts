import { afterEach, describe, expect, test, vi } from "vitest";
import type { CronDeps } from "@/lib/alerts/cron";
import type { AlertsDb } from "@/lib/alerts/db";
import * as templates from "@/lib/alerts/templates";
import { drainConfirmations, runDigest, runWatchdog } from "@/lib/alerts/runDigest";
import { hashToken, verifyManageToken, verifyUnsubscribeToken } from "@/lib/alerts/tokens";

vi.mock("@/lib/alerts/templates", async (orig) => {
	const actual = await orig<typeof import("@/lib/alerts/templates")>();
	return { ...actual, digestEmail: vi.fn(actual.digestEmail) };
});

const monday = new Date("2026-12-14T11:00:00Z");
const cutoff = "2026-12-10T11:00:00Z";
const run = { runId: "run", cutoffAt: monday.toISOString(), completed: false };
const healthy = { runId: "run", completedAt: run.cutoffAt, sent: 100, skipped: 25, failed: 0, unknown: 0 };
const empty = { sent: 0, skipped: 0, failed: 0, unknown: 0, paused: false };
const ok = { ok: true, messageId: "msg" } as const;
const failure = { ok: false, retryable: false, suppressed: false, error: "rejected" } as const;
const siteUrl = "https://example.org";
const secret = "test-secret";

afterEach(() => { vi.restoreAllMocks(); });

function fakeDeps(count = 1) {
	const rows = Array.from({ length: count }, (_, i) => ({
		deliveryId: `d${i}`, subscriberId: `s${i}`, email: `user${i}@example.org`, status: "queued",
		alerts: [{ kind: "all" as const, value: "", label: "jobs", last_cutoff_at: cutoff }],
	}));
	const db = {
		startRun: vi.fn<AlertsDb["startRun"]>().mockResolvedValue(run),
		minCutoff: vi.fn<AlertsDb["minCutoff"]>().mockResolvedValue(cutoff),
		claimDeliveries: vi.fn<AlertsDb["claimDeliveries"]>(async ({ limit }) => {
			const batch = rows.filter(row => row.status === "queued").slice(0, limit);
			for (const row of batch) row.status = "sending";
			return batch;
		}),
		finishDelivery: vi.fn<AlertsDb["finishDelivery"]>(async ({ deliveryId, status }) => {
			const row = rows.find(row => row.deliveryId === deliveryId)!;
			expect(row.status).toBe("sending");
			row.status = status;
			if (status === "sent" || status === "skipped") row.alerts[0].last_cutoff_at = run.cutoffAt;
			return true;
		}),
		finishRun: vi.fn<AlertsDb["finishRun"]>().mockResolvedValue(null),
		recordEvent: vi.fn<AlertsDb["recordEvent"]>(),
		runStatus: vi.fn<AlertsDb["runStatus"]>().mockResolvedValue(healthy),
		dueConfirmations: vi.fn<AlertsDb["dueConfirmations"]>().mockResolvedValue([]),
		canSend: vi.fn<AlertsDb["canSend"]>().mockResolvedValue(true),
		prepareConfirmation: vi.fn<AlertsDb["prepareConfirmation"]>().mockResolvedValue(true),
		finishConfirmation: vi.fn<AlertsDb["finishConfirmation"]>().mockResolvedValue(true),
	};
	const send = vi.fn<CronDeps["send"]>().mockResolvedValue(ok);
	const fetchJobs = vi.fn<CronDeps["fetchJobs"]>().mockResolvedValue([{
		job_id: "1", org: "Yale", job_title: "Researcher", first_seen_at: "2026-12-13T09:00:00Z",
		location: null, department: null, url: "https://example.org/job",
	}]);
	const newestFirstSeen = vi.fn<CronDeps["newestFirstSeen"]>().mockResolvedValue(run.cutoffAt);
	const sleep = vi.fn<CronDeps["sleep"]>().mockResolvedValue(undefined);
	const deps: CronDeps = {
		db: db as unknown as AlertsDb, send, fetchJobs, newestFirstSeen, sleep, now: () => monday,
		cfg: {
			siteUrl, tokenSecret: secret, sendingEnabled: true, founderEmail: "owner@example.org", replyTo: null,
			pilot: false, supabaseUrl: siteUrl, serviceKey: "service", anonKey: "anon", turnstileSecret: "secret",
		},
	};
	return { deps, db, rows, send, fetchJobs, newestFirstSeen, sleep };
}

describe("runDigest", () => {
	test("an opt-out after a batch claim prevents sending and preserves the cutoff", async () => {
		const { deps, db, rows, send } = fakeDeps();
		db.canSend.mockResolvedValue(false);
		expect(await runDigest(deps)).toEqual({ ...empty, failed: 1 });
		expect(send).not.toHaveBeenCalled();
		expect(rows[0].alerts[0].last_cutoff_at).toBe(cutoff);
	});

	test("no matching jobs skips and advances", async () => {
		const { deps, db, rows, send } = fakeDeps();
		rows[0].alerts[0].last_cutoff_at = "2026-12-13T10:00:00Z";
		expect(await runDigest(deps)).toEqual({ ...empty, skipped: 1 });
		expect(db.finishDelivery).toHaveBeenCalledWith({
			deliveryId: "d0", status: "skipped", jobCount: 0, messageId: null, error: null, now: monday,
		});
		expect(rows[0].alerts[0].last_cutoff_at).toBe(run.cutoffAt);
		expect(send).not.toHaveBeenCalled();
	});

	test("retryable send error requeues and stops; retry resumes", async () => {
		const { deps, db, rows, send, fetchJobs, sleep } = fakeDeps(3);
		send.mockResolvedValueOnce(ok).mockResolvedValueOnce({ ...failure, retryable: true });
		expect(await runDigest(deps)).toEqual({ ...empty, sent: 1, paused: true });
		expect(rows.map(row => row.status)).toEqual(["sent", "queued", "queued"]);
		expect(send).toHaveBeenCalledTimes(2);
		expect(sleep.mock.calls).toEqual([[200]]);
		expect(db.finishRun).toHaveBeenCalledWith({ runId: run.runId, now: monday });

		deps.now = () => new Date("2026-12-14T12:00:00Z");
		expect(await runDigest(deps)).toEqual({ ...empty, sent: 2 });
		expect(db.startRun).toHaveBeenLastCalledWith({ runDate: "2026-12-14", now: deps.now() });
		expect(fetchJobs.mock.calls).toEqual([[cutoff, run.cutoffAt], [cutoff, run.cutoffAt]]);
		expect(send.mock.calls.map(([msg]) => msg.to)).toEqual([rows[0].email, rows[1].email, rows[1].email, rows[2].email]);
		expect(rows.map(row => row.status)).toEqual(["sent", "sent", "sent"]);
		expect(db.finishRun).toHaveBeenCalledTimes(2);
	});

	test("suppressed recipient is failed and recorded as bounce", async () => {
		const { deps, send, db, rows } = fakeDeps();
		send.mockResolvedValue({ ...failure, suppressed: true });
		expect(await runDigest(deps)).toEqual({ ...empty, failed: 1 });
		expect(rows[0].status).toBe("failed");
		expect(db.finishDelivery).toHaveBeenCalledBefore(db.recordEvent);
		expect(db.recordEvent).toHaveBeenCalledWith({ email: rows[0].email, type: "bounce", now: monday });
	});

	test("permanent errors fail without suppression and sending continues", async () => {
		const { deps, send, db, rows } = fakeDeps(2);
		send.mockResolvedValueOnce(failure);
		expect(await runDigest(deps)).toEqual({ ...empty, failed: 1, sent: 1 });
		expect(rows.map(row => row.status)).toEqual(["failed", "sent"]);
		expect(db.recordEvent).not.toHaveBeenCalled();
	});

	test("a thrown send stays sending and the next delivery proceeds", async () => {
		const { deps, db, send, rows, sleep } = fakeDeps(2);
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		send.mockRejectedValueOnce(new Error("user0@example.org ?t=secret"));
		expect(await runDigest(deps)).toEqual({ ...empty, sent: 1, unknown: 1 });
		expect(rows.map(row => row.status)).toEqual(["sending", "sent"]);
		expect(db.finishDelivery).toHaveBeenCalledOnce();
		expect(db.finishDelivery).toHaveBeenCalledWith({
			deliveryId: "d1", status: "sent", jobCount: 1, messageId: "msg", error: null, now: monday,
		});
		expect(sleep.mock.calls).toEqual([[200]]);
		expect(log.mock.calls.flat().join(" ")).not.toMatch(/user0|secret/);
	});

	test("sending disabled does nothing", async () => {
		const { deps, db, send } = fakeDeps();
		deps.cfg.sendingEnabled = false;
		const log = vi.spyOn(console, "info").mockImplementation(() => {});
		expect(await runDigest(deps)).toEqual(empty);
		expect(log).toHaveBeenCalled();
		expect(db.startRun).not.toHaveBeenCalled();
		expect(db.claimDeliveries).not.toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
	});

	test("Monday email avoids assuming a fixed start date", async () => {
		const { deps, send } = fakeDeps();
		await runDigest(deps);
		expect(send.mock.calls[0][0].text).not.toContain("since Thursday");
	});

	test("Thursday uses the UTC date without assuming a Monday cutoff", async () => {
		const { deps, db, send } = fakeDeps();
		deps.now = () => new Date("2026-12-18T01:00:00+14:00");
		await runDigest(deps);
		expect(db.startRun).toHaveBeenCalledWith({ runDate: "2026-12-17", now: deps.now() });
		expect(send.mock.calls[0][0].text).not.toContain("since Monday");
	});

	test("email carries List-Unsubscribe headers with a verifiable unsubscribe token", async () => {
		const { deps, send } = fakeDeps();
		deps.cfg.replyTo = "reply@example.org";
		await runDigest(deps);
		const { headers, text } = send.mock.calls[0][0];
		const token = headers!["List-Unsubscribe"].match(/\?t=([^>]+)>$/)![1];
		expect(headers).toEqual({
			"List-Unsubscribe": `<${siteUrl}/api/alerts/unsubscribe?t=${token}>`,
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click", "Reply-To": deps.cfg.replyTo,
		});
		expect(await verifyUnsubscribeToken(token, secret)).toBe("s0");
		expect(text).toContain(`${siteUrl}/alerts/unsubscribe?t=${token}`);
		const manage = text.match(/manage\?t=(\S+)/)![1];
		expect(text).toContain(`${siteUrl}/alerts/manage?t=${manage}`);
		expect(await verifyManageToken(manage, secret, monday.getTime() / 1000)).toBe("s0");
	});

	test("completed runs return before fetching or claiming", async () => {
		const { deps, db, fetchJobs } = fakeDeps();
		db.startRun.mockResolvedValue({ ...run, completed: true });
		expect(await runDigest(deps)).toEqual(empty);
		expect(fetchJobs).not.toHaveBeenCalled();
		expect(db.claimDeliveries).not.toHaveBeenCalled();
	});

	test("no queued cutoff still allows the claim RPC to expire stale sends", async () => {
		const { deps, db, fetchJobs } = fakeDeps(0);
		db.minCutoff.mockResolvedValue(null);
		expect(await runDigest(deps)).toEqual(empty);
		expect(fetchJobs).not.toHaveBeenCalled();
		expect(db.claimDeliveries).toHaveBeenCalledOnce();
		expect(db.finishRun).toHaveBeenCalledOnce();
	});

	test("fetches jobs once across batches of 25 and paces across the boundary", async () => {
		const { deps, db, fetchJobs, sleep } = fakeDeps(26);
		expect(await runDigest(deps)).toEqual({ ...empty, sent: 26 });
		expect(fetchJobs).toHaveBeenCalledOnce();
		expect(db.claimDeliveries).toHaveBeenCalledTimes(3);
		expect(db.claimDeliveries).toHaveBeenCalledWith({ runId: run.runId, limit: 25, now: monday });
		expect(sleep).toHaveBeenCalledTimes(25);
	});

	test("the time budget returns unattempted claims to the queue", async () => {
		const { deps, db, rows, send } = fakeDeps(26);
		send.mockImplementationOnce(async () => {
			deps.now = () => new Date(monday.getTime() + 9 * 60_000);
			return ok;
		});
		expect(await runDigest(deps)).toEqual({ ...empty, sent: 1, paused: true });
		expect(db.claimDeliveries).toHaveBeenCalledOnce();
		expect(rows.slice(1).every(row => row.status === "queued")).toBe(true);
		expect(db.finishRun).toHaveBeenCalledOnce();
	});

	test("a template throw fails that subscriber and still sends to the next", async () => {
		const { deps, rows, send } = fakeDeps(2);
		vi.mocked(templates.digestEmail).mockImplementationOnce(() => { throw new Error("template"); });
		vi.spyOn(console, "error").mockImplementation(() => {});
		expect(await runDigest(deps)).toEqual({ ...empty, sent: 1, failed: 1 });
		expect(send).toHaveBeenCalledOnce();
		expect(rows.map(row => row.status)).toEqual(["failed", "sent"]);
	});

	test("a recordEvent failure after a suppressed send is logged and the run continues", async () => {
		const { deps, db, rows, send } = fakeDeps(2);
		send.mockResolvedValueOnce({ ok: false, retryable: false, suppressed: true, error: "suppressed" });
		db.recordEvent.mockRejectedValueOnce(new Error("offline"));
		vi.spyOn(console, "error").mockImplementation(() => {});
		expect(await runDigest(deps)).toEqual({ ...empty, sent: 1, failed: 1 });
		expect(rows.map(row => row.status)).toEqual(["failed", "sent"]);
	});

	test("a pacing delay cannot start another send past the deadline", async () => {
		const { deps, rows, sleep, send } = fakeDeps(2);
		sleep.mockImplementationOnce(async () => {
			deps.now = () => new Date(monday.getTime() + 9 * 60_000);
		});
		expect(await runDigest(deps)).toEqual({ ...empty, sent: 1, paused: true });
		expect(send).toHaveBeenCalledOnce();
		expect(rows.map(row => row.status)).toEqual(["sent", "queued"]);
	});

	test("a failed delivery write releases only unattempted claims", async () => {
		const { deps, db, rows, send } = fakeDeps(3);
		db.finishDelivery.mockRejectedValueOnce(new Error("offline"));
		await expect(runDigest(deps)).rejects.toThrow("offline");
		expect(send).toHaveBeenCalledOnce();
		expect(rows.map(row => row.status)).toEqual(["sending", "queued", "queued"]);
		expect(db.finishRun).toHaveBeenCalledOnce();
	});
});

describe("drainConfirmations", () => {
	test("a sendConfirmation throw on item 1 still processes item 2", async () => {
		const { deps, db, send } = fakeDeps();
		db.dueConfirmations.mockResolvedValue([
			{ alertId: "a1", email: "a@example.org", label: "A" },
			{ alertId: "a2", email: "b@example.org", label: "B" },
		]);
		send.mockRejectedValueOnce(new Error("boom"));
		vi.spyOn(console, "error").mockImplementation(() => {});
		expect(await drainConfirmations(deps)).toBe(2);
		expect(send).toHaveBeenCalledTimes(2);
		expect(db.finishConfirmation).toHaveBeenCalledTimes(2);
	});

	test("sending disabled does nothing", async () => {
		const { deps, db, send } = fakeDeps();
		deps.cfg.sendingEnabled = false;
		const log = vi.spyOn(console, "info").mockImplementation(() => {});
		expect(await drainConfirmations(deps)).toBe(0);
		expect(log).toHaveBeenCalled();
		expect(db.dueConfirmations).not.toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
	});

	test("drains due confirmations and records each outcome", async () => {
		const { deps, db, send, sleep } = fakeDeps();
		db.dueConfirmations.mockResolvedValue([
			{ alertId: "a", email: "a@example.org", label: "jobs" },
			{ alertId: "b", email: "b@example.org", label: "research jobs" },
		]);
		send.mockResolvedValueOnce(failure);
		expect(await drainConfirmations(deps)).toBe(2);
		expect(db.dueConfirmations).toHaveBeenCalledWith({ limit: 50, now: monday });
		expect(send).toHaveBeenCalledTimes(2);
		expect(sleep.mock.calls).toEqual([[200]]);
		const msg = send.mock.calls[1][0];
		expect(msg.to).toBe("b@example.org");
		expect(msg.subject).toContain("research jobs");
		const token = msg.text.match(/confirm\?t=(\S+)/)![1];
		expect(db.finishConfirmation).toHaveBeenCalledTimes(2);
		expect(db.finishConfirmation).toHaveBeenCalledWith({ alertId: "b", outcome: "sent", tokenHash: await hashToken(token), now: monday });
	});

	test("passes a custom limit and returns zero when none are due", async () => {
		const { deps, db } = fakeDeps();
		expect(await drainConfirmations(deps, 3)).toBe(0);
		expect(db.dueConfirmations).toHaveBeenCalledWith({ limit: 3, now: monday });
	});
});

describe("runWatchdog", () => {
	test.each([
		["an incomplete run", { ...healthy, completedAt: null }],
		["a missing run", null],
		["more than five failures above five percent", { ...healthy, failed: 6 }],
		["unknown deliveries counted as failures", { ...healthy, failed: 2, unknown: 4 }],
	] as const)("%s emails the founder", async (_, status) => {
		const { deps, db, send } = fakeDeps();
		db.runStatus.mockResolvedValue(status);
		await runWatchdog(deps);
		expect(db.runStatus).toHaveBeenCalledWith({ runDate: "2026-12-14" });
		expect(send).toHaveBeenCalledOnce();
		expect(send.mock.calls[0][0].to).toBe(deps.cfg.founderEmail);
	});

	test.each([[100, 0], [1, 5], [114, 6]])("a healthy run doesn't email the founder (%i sent, %i failed)", async (sent, failed) => {
		const { deps, db, send, newestFirstSeen } = fakeDeps();
		db.runStatus.mockResolvedValue({ ...healthy, sent, failed });
		newestFirstSeen.mockResolvedValue("2026-12-13T05:00:00Z");
		await runWatchdog(deps);
		expect(send).not.toHaveBeenCalled();
	});

	test("a newest job over 30 hours old emails the founder", async () => {
		const { deps, send, newestFirstSeen } = fakeDeps();
		newestFirstSeen.mockResolvedValue("2026-12-13T04:59:59Z");
		await runWatchdog(deps);
		expect(send).toHaveBeenCalledOnce();
		expect(send.mock.calls[0][0].to).toBe(deps.cfg.founderEmail);
	});

	test("a missing newest job date is treated as a stale feed", async () => {
		const { deps, send, newestFirstSeen } = fakeDeps();
		newestFirstSeen.mockResolvedValue(null);
		await runWatchdog(deps);
		expect(send).toHaveBeenCalledOnce();
		expect(send.mock.calls[0][0].text).toContain("may be stale");
	});

	test("logs and skips when no founder address is configured", async () => {
		const { deps, db, send } = fakeDeps();
		db.runStatus.mockResolvedValue(null);
		deps.cfg.founderEmail = null;
		const log = vi.spyOn(console, "warn").mockImplementation(() => {});
		await runWatchdog(deps);
		expect(log).toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
	});

	test("does not send when disabled", async () => {
		const { deps, db, send } = fakeDeps();
		deps.cfg.sendingEnabled = false;
		db.runStatus.mockResolvedValue(null);
		await runWatchdog(deps);
		expect(send).not.toHaveBeenCalled();
	});
});
