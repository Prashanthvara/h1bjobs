export async function verifyTurnstile(a: {
	token: string;
	secret: string;
	ip: string;
	hostnames: string[];
	action: "alert-signup";
	fetchImpl?: typeof fetch;
}): Promise<boolean | null> {
	const request = a.fetchImpl ?? fetch;
	try {
		const response = await request("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
			method: "POST",
			signal: AbortSignal.timeout(5000),
			body: new URLSearchParams({ secret: a.secret, response: a.token, remoteip: a.ip }),
		});
		if (!response.ok) return null;
		const result = await response.json();
		if (result["error-codes"]?.some((code: string) => ["missing-input-secret", "invalid-input-secret", "internal-error"].includes(code))) return null;
		return result.success === true && result.action === a.action && a.hostnames.includes(result.hostname);
	} catch {
		return null;
	}
}
