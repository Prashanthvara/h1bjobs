const subtle = globalThis.crypto.subtle;
const encoder = new TextEncoder();
const hmac = { name: "HMAC", hash: "SHA-256" };

function base64url(bytes: Uint8Array): string {
	return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function hashToken(token: string): Promise<string> {
	const digest = await subtle.digest("SHA-256", encoder.encode(token));
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function newConfirmToken(): Promise<{ token: string; hash: string }> {
	// Export 32 random bytes from a fresh 256-bit WebCrypto key.
	const key = await subtle.generateKey({ ...hmac, length: 256 }, true, ["sign"]);
	const token = base64url(new Uint8Array(await subtle.exportKey("raw", key)));
	return { token, hash: await hashToken(token) };
}

function hmacKey(secret: string, usage: "sign" | "verify") {
	return subtle.importKey("raw", encoder.encode(secret), hmac, false, [usage]);
}

async function sign(payload: string, secret: string): Promise<string> {
	const key = await hmacKey(secret, "sign");
	const signature = await subtle.sign("HMAC", key, encoder.encode(payload));
	return `${payload}.${base64url(new Uint8Array(signature))}`;
}

async function verify(payload: string, signature: string, secret: string): Promise<boolean> {
	if (!/^[A-Za-z0-9_-]{43}$/.test(signature)) return false;
	const raw = atob(signature.replace(/-/g, "+").replace(/_/g, "/") + "=");
	const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
	// Reject noncanonical padding bits before WebCrypto compares the MAC.
	if (base64url(bytes) !== signature) return false;
	const key = await hmacKey(secret, "verify");
	return subtle.verify("HMAC", key, bytes, encoder.encode(payload));
}

export async function signManageToken(
	subscriberId: string,
	secret: string,
	nowSec: number,
	ttlSec = 60 * 86400,
): Promise<string> {
	return sign(`m.${subscriberId}.${nowSec + ttlSec}`, secret);
}

export async function verifyManageToken(token: string, secret: string, nowSec: number): Promise<string | null> {
	const parts = token.split(".");
	const [kind, id, expiry, signature] = parts;
	if (parts.length !== 4 || kind !== "m" || !id || !/^\d+$/.test(expiry)) return null;
	const expSec = Number(expiry);
	if (!Number.isSafeInteger(expSec) || nowSec >= expSec) return null;
	return (await verify(`m.${id}.${expiry}`, signature, secret)) ? id : null;
}

export async function signUnsubscribeToken(subscriberId: string, secret: string): Promise<string> {
	return sign(`u.${subscriberId}`, secret);
}

export async function verifyUnsubscribeToken(token: string, secret: string): Promise<string | null> {
	const parts = token.split(".");
	const [kind, id, signature] = parts;
	if (parts.length !== 3 || kind !== "u" || !id) return null;
	return (await verify(`u.${id}`, signature, secret)) ? id : null;
}
