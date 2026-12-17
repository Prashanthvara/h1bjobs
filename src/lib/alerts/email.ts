import { DISPOSABLE_DOMAINS } from "@/lib/alerts/disposableDomains";

const localPart = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const domainLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function normalizeEmail(input: string): string | null {
	// Check first because trimming and case folding can hide non-ASCII input.
	if (/\P{ASCII}/u.test(input)) return null;
	const email = input.trim().toLowerCase();
	if (email.length > 254) return null;

	const [local, domain, extra] = email.split("@");
	if (!domain || extra !== undefined || local.length > 64 || !localPart.test(local)) return null;
	if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;

	const labels = domain.split(".");
	if (labels.length < 2 || !labels.every((label) => domainLabel.test(label))) return null;
	return email;
}

export function emailDomain(email: string): string {
	return email.slice(email.lastIndexOf("@") + 1).toLowerCase();
}

export function isDisposable(email: string): boolean {
	let domain = emailDomain(email);
	while (domain.includes(".")) {
		if (DISPOSABLE_DOMAINS.has(domain)) return true;
		domain = domain.slice(domain.indexOf(".") + 1);
	}
	return false;
}

const domainCorrections = new Map([
	["gmial.com", "gmail.com"],
	["gmal.com", "gmail.com"],
	["gmai.com", "gmail.com"],
	["gmail.con", "gmail.com"],
	["yaho.com", "yahoo.com"],
	["yhaoo.com", "yahoo.com"],
	["outlok.com", "outlook.com"],
	["outllook.com", "outlook.com"],
	["hotmial.com", "hotmail.com"],
	["hotmal.com", "hotmail.com"],
	["iclod.com", "icloud.com"],
	["icoud.com", "icloud.com"],
	["iclould.com", "icloud.com"],
]);

export function suggestEmail(email: string): string | null {
	const normalized = normalizeEmail(email);
	if (!normalized) return null;
	const [local, domain] = normalized.split("@");
	const correction = domainCorrections.get(domain);
	return correction ? `${local}@${correction}` : null;
}
