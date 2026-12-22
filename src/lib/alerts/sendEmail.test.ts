import { expect, test, vi } from "vitest";
import { createSender } from "@/lib/alerts/sendEmail";

const msg = { to: "user+alerts@example.com", subject: "New jobs", html: "<p>Jobs</p>", text: "Jobs" };
const from = { email: "alerts@h1bcapexemptjobs.com", name: "H1B Cap-Exempt Jobs" };

test("uses the binding fields and passes through the one-click unsubscribe headers", async () => {
	const send = vi.fn().mockResolvedValue({ messageId: "m1" });
	const replyTo = "help@example.com";
	const headers = {
		"List-Unsubscribe": "<https://h1bcapexemptjobs.com/api/alerts/unsubscribe?t=u.1.sig>",
		"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
	};
	const result = await createSender({ send }, { replyTo, enabled: true })({
		...msg,
		headers: { ...headers, From: "bad", To: "bad", cc: "bad", Bcc: "bad", Subject: "bad", "Reply-To": "bad" },
	});
	expect(send).toHaveBeenCalledWith({ ...msg, from, replyTo, headers });
	expect(result).toEqual({ ok: true, messageId: "m1" });
});

test("omits unset replyTo and handles a missing message ID", async () => {
	const send = vi.fn().mockResolvedValue(undefined);
	expect(await createSender({ send }, { replyTo: null, enabled: true })(msg)).toEqual({ ok: true, messageId: null });
	expect(send.mock.calls[0][0]).toStrictEqual({ ...msg, from });
});

function failedSend(error: Error) {
	const send = vi.fn().mockRejectedValue(error);
	return createSender({ send }, { replyTo: null, enabled: true })(msg);
}

test.each([
	"E_DAILY_LIMIT_EXCEEDED", "E_RATE_LIMIT_EXCEEDED",
	"E_EMAIL_SENDING_NOT_READY", 429, "429", 10004, "10004",
])("retries provider code %s", async (code) => {
	const result = await failedSend(Object.assign(new Error("try again"), { code }));
	expect(result).toMatchObject({ ok: false, retryable: true, suppressed: false });
});

test("does not retry an ambiguous internal server error", async () => {
	const result = await failedSend(Object.assign(new Error("boom"), { code: "E_INTERNAL_SERVER_ERROR" }));
	expect(result).toMatchObject({ ok: false, retryable: false, suppressed: false });
});

test("retries HTTP 429", async () => {
	const result = await failedSend(Object.assign(new Error("slow down"), { status: 429 }));
	expect(result).toMatchObject({ ok: false, retryable: true, suppressed: false });
});

test.each(["E_RECIPIENT_SUPPRESSED", 10205, "10205"])("never retries suppression %s", async (code) => {
	const result = await failedSend(Object.assign(new Error("suppressed"), { code, status: 429 }));
	expect(result).toMatchObject({ ok: false, retryable: false, suppressed: true });
});

test("keeps the permanent error code and message without the address", async () => {
	const error = Object.assign(new Error("invalid recipient " + msg.to), { code: "E_VALIDATION_ERROR" });
	const result = await failedSend(error);
	expect(result).toMatchObject({ ok: false, retryable: false, suppressed: false });
	if (result.ok) throw new Error("expected a failed send");
	expect(result.error).toContain(error.code);
	expect(result.error).toContain("invalid recipient");
	expect(result.error).not.toContain(msg.to);
});

test("treats an invalid binding argument as permanent", async () => {
	expect(await failedSend(new TypeError("bad argument"))).toEqual({
		ok: false, retryable: false, suppressed: false, error: "bad argument",
	});
});

test("reports a missing binding", async () => {
	expect(await createSender(undefined, { replyTo: null, enabled: true })(msg)).toEqual({
		ok: false, retryable: false, suppressed: false, error: "email binding missing",
	});
});

test("a disabled sender fails without calling the binding", async () => {
	const send = vi.fn();
	const result = await createSender({ send }, { replyTo: null, enabled: false })(msg);
	expect(result).toMatchObject({ ok: false, retryable: false, suppressed: false });
	expect(result.ok === false && result.error).toContain("E_SENDING_DISABLED");
	expect(send).not.toHaveBeenCalled();
});

test("pilot recipient check applies to every provider handoff", async () => {
	const send = vi.fn().mockResolvedValue({ messageId: "test" });
	const sender = createSender({ send }, { enabled: true, replyTo: null, recipients: ["pilot@example.org"] });
	expect(await sender(msg)).toMatchObject({ ok: false, error: "E_PILOT_RECIPIENT" });
	expect(send).not.toHaveBeenCalled();
	expect(await sender({ ...msg, to: "pilot@example.org" })).toMatchObject({ ok: true });
	expect(send).toHaveBeenCalledOnce();
});
