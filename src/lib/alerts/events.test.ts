import { expect, test, vi } from "vitest";
import type { AlertsDb } from "@/lib/alerts/db";
import { handleEmailEvents } from "@/lib/alerts/events";

const now = new Date("2026-12-17T12:00:00Z");
const recipient = "alice@example.org";

function message(body: unknown) {
	return { body, ack: vi.fn(), retry: vi.fn() };
}

function event(name: string, bounce?: string) {
	return message({
		type: `cf.email.sending.message.${name}`,
		payload: { recipient, bounce: bounce ? { type: bounce } : undefined },
		metadata: { eventTimestamp: "2026-12-17T11:00:00Z" },
	});
}

function fakeDb() {
	const recordEvent = vi.fn<AlertsDb["recordEvent"]>().mockResolvedValue(undefined);
	return { recordEvent, db: { recordEvent } as unknown as AlertsDb };
}

test("handleEmailEvents records hard bounces and complaints at the supplied time", async () => {
	const { db, recordEvent } = fakeDb();
	const messages = [event("bounced", "hard"), event("complained")];
	await handleEmailEvents(messages, db, now);
	expect(recordEvent.mock.calls).toEqual([
		[{ email: recipient, type: "bounce", now }],
		[{ email: recipient, type: "complaint", now }],
	]);
	for (const msg of messages) {
		expect(msg.ack).toHaveBeenCalledOnce();
		expect(msg.retry).not.toHaveBeenCalled();
	}
});

test("handleEmailEvents acks delivered and deferred events without a db call", async () => {
	const { db, recordEvent } = fakeDb();
	const messages = [event("delivered"), event("deferred", "soft")];
	await handleEmailEvents(messages, db, now);
	expect(recordEvent).not.toHaveBeenCalled();
	for (const msg of messages) expect(msg.ack).toHaveBeenCalledOnce();
});

test("handleEmailEvents records every bounced event, soft or without a bounce type", async () => {
	const { db, recordEvent } = fakeDb();
	const noBounce = message({ type: "cf.email.sending.message.bounced", payload: { recipient } });
	const messages = [event("bounced", "soft"), noBounce];
	await handleEmailEvents(messages, db, now);
	expect(recordEvent.mock.calls).toEqual([
		[{ email: recipient, type: "bounce", now }],
		[{ email: recipient, type: "bounce", now }],
	]);
	for (const msg of messages) expect(msg.ack).toHaveBeenCalledOnce();
});

test("handleEmailEvents acks and logs malformed events without their payload", async () => {
	const { db, recordEvent } = fakeDb();
	const messages = [message(null), message({ type: "cf.email.sending.message.complained",
		payload: { recipient: [recipient], token: "secret" } }), message({ type: "cf.email.sending.message.bounced", payload: { recipient: 5 } })];
	const log = vi.spyOn(console, "warn").mockImplementation(() => {});
	try {
		await handleEmailEvents(messages, db, now);
		expect(recordEvent).not.toHaveBeenCalled();
		for (const msg of messages) expect(msg.ack).toHaveBeenCalledOnce();
		expect(log).toHaveBeenCalledTimes(messages.length);
		expect(JSON.stringify(log.mock.calls)).not.toMatch(/alice|secret/);
	} finally {
		log.mockRestore();
	}
});

test("handleEmailEvents retries only the message whose database write threw", async () => {
	const { db, recordEvent } = fakeDb();
	recordEvent.mockRejectedValueOnce(new Error("offline"));
	const first = event("complained");
	const second = event("bounced", "hard");
	await handleEmailEvents([first, second], db, now);
	expect(first.retry).toHaveBeenCalledOnce();
	expect(first.ack).not.toHaveBeenCalled();
	expect(second.ack).toHaveBeenCalledOnce();
	expect(second.retry).not.toHaveBeenCalled();
});
