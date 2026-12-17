import { describe, expect, test, vi } from "vitest";
import { planCron, runCron, type CronDeps } from "@/lib/alerts/cron";

describe("planCron", () => {
	test.each([
		["2026-12-14T11:00:00Z", ["confirmations", "purge", "digest"]],
		["2026-12-17T12:30:00Z", ["confirmations", "purge", "digest"]],
		["2026-12-15T11:00:00Z", ["confirmations", "purge"]],
		["2026-12-14T13:05:00Z", ["confirmations", "purge", "watchdog"]],
		["2026-12-18T01:00:00+12:00", ["confirmations", "purge", "watchdog"]],
		["2026-12-14T10:59:00Z", ["confirmations", "purge"]],
		["2026-12-15T13:00:00Z", ["confirmations", "purge"]],
	] as const)("%s", (iso, jobs) => {
		expect(planCron(new Date(iso))).toEqual(jobs);
	});
});

test("runCron runs each job in order even when earlier jobs throw, without logging sensitive data", async () => {
	const now = new Date("2026-12-14T11:00:00Z");
	const error = new Error("alice@example.org ?t=secret");
	const db = {
		dueConfirmations: vi.fn().mockRejectedValue(error),
		purge: vi.fn().mockRejectedValue(error),
		startRun: vi.fn().mockResolvedValue({ completed: true }),
	};
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	try {
		await runCron(now, { db, now: () => now, cfg: { sendingEnabled: true } } as unknown as CronDeps);
		expect(db.dueConfirmations).toHaveBeenCalledBefore(db.purge);
		expect(db.purge).toHaveBeenCalledWith({ now });
		expect(db.purge).toHaveBeenCalledBefore(db.startRun);
		expect(log).toHaveBeenCalledTimes(2);
		expect(log.mock.calls.flat().join(" ")).not.toMatch(/alice|secret/);
	} finally {
		log.mockRestore();
	}
});
