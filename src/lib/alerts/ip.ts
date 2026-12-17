// The URL parser validates IPv6 and normalizes case, leading zeros and embedded IPv4.
function canonicalIPv6(ip: string): string {
	return new URL(`http://[${ip}]/`).hostname.slice(1, -1);
}

export function ipRange(ip: string): string {
	if (!ip.includes(":")) {
		const octets = ip.split(".");
		if (octets.length !== 4 || !octets.every((n) => /^(0|[1-9]\d{0,2})$/.test(n) && Number(n) <= 255)) {
			return "unknown";
		}
		return `${octets.slice(0, 3).join(".")}.0/24`;
	}

	if (!/^[0-9a-f:.]+$/i.test(ip)) return "unknown";
	try {
		const canonical = canonicalIPv6(ip);
		const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonical);
		if (mapped) {
			const hi = parseInt(mapped[1], 16);
			const lo = parseInt(mapped[2], 16);
			return `${hi >> 8}.${hi & 255}.${lo >> 8}.0/24`;
		}
		const [left, right] = canonical.split("::");
		const groups = left ? left.split(":") : [];
		if (right !== undefined) {
			const tail = right ? right.split(":") : [];
			const zeros = 8 - groups.length - tail.length;
			groups.push(...Array(zeros).fill("0"), ...tail);
		}
		const prefix = groups.slice(0, 4).join(":");
		return `${canonicalIPv6(prefix + "::")}/64`;
	} catch {
		return "unknown";
	}
}
