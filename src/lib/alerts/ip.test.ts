import { expect, test } from "vitest";
import { ipRange } from "@/lib/alerts/ip";

test("ipv4 /24 and ipv6 /64", () => {
	expect(ipRange("203.0.113.77")).toBe("203.0.113.0/24");
	expect(ipRange("2001:db8:abcd:12:1::5")).toBe("2001:db8:abcd:12::/64");
	expect(ipRange("")).toBe("unknown");
});

test("equivalent IPv6 prefixes share a range even with compressed leading groups", () => {
	expect(ipRange("2001:0DB8:0000:0000:1234:5678:0:1")).toBe("2001:db8::/64");
	expect(ipRange("2001:db8::1")).toBe("2001:db8::/64");
	expect(ipRange("2001::1:2:3:4:5")).toBe("2001:0:0:1::/64");
	expect(ipRange("::1")).toBe("::/64");
});

test("invalid addresses use the unknown range", () => {
	for (const ip of ["unknown", "256.1.1.1", "1.2.3", "1.2.3.4:80", "1::2::3", "abcd:1", "gg::1"]) {
		expect(ipRange(ip)).toBe("unknown");
	}
});

test("IPv4-mapped IPv6 maps to the IPv4 /24", () => {
	expect(ipRange("::ffff:203.0.113.77")).toBe("203.0.113.0/24");
	expect(ipRange("::ffff:cb00:714d")).toBe("203.0.113.0/24");
});
