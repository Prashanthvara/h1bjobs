import { expect, test, vi } from "vitest";
import { verifyTurnstile } from "@/lib/alerts/turnstile";

const input = {
	token: "challenge-token",
	secret: "server-secret",
	ip: "192.0.2.1",
	hostnames: ["example.com", "www.example.com"],
	action: "alert-signup" as const,
};
const valid = { success: true, action: "alert-signup", hostname: "www.example.com" };

test("posts the token, secret and IP to Siteverify and accepts a matching response", async () => {
	const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(valid));
	expect(await verifyTurnstile({ ...input, fetchImpl })).toBe(true);
	const [url, init] = fetchImpl.mock.calls[0];
	expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
	expect(init?.method).toBe("POST");
	expect(Object.fromEntries(await new Request(url, init).formData())).toEqual({
		secret: input.secret, response: input.token, remoteip: input.ip,
	});
});

test.each([
	{ ...valid, action: "login" },
	{ ...valid, hostname: "www.example.com.evil.test" },
	{ ...valid, success: false },
	{ ...valid, success: "false" },
])("rejects a mismatched verification response %o", async (body) => {
	expect(await verifyTurnstile({ ...input, fetchImpl: async () => Response.json(body) })).toBe(false);
});

test("fails closed on network errors, HTTP failures and malformed responses", async () => {
	const fetchImpl = vi.fn<typeof fetch>()
		.mockRejectedValueOnce(new Error("offline"))
		.mockResolvedValueOnce(Response.json(valid, { status: 500 }))
		.mockResolvedValueOnce(new Response("bad json"));
	for (let i = 0; i < 3; i++) {
		expect(await verifyTurnstile({ ...input, fetchImpl })).toBe(false);
	}
});

test("passes a 5 second abort signal and fails closed on timeout", async () => {
	const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new DOMException("timed out", "TimeoutError"));
	expect(await verifyTurnstile({ ...input, fetchImpl })).toBe(false);
	expect(fetchImpl.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
});
