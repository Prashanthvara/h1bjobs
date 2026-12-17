import { expect, test } from "vitest";
import { emailDomain, isDisposable, normalizeEmail, suggestEmail } from "@/lib/alerts/email";

test("normalizes case and whitespace", () => {
	expect(normalizeEmail("  A.Kumar@JHU.edu ")).toBe("a.kumar@jhu.edu");
	expect(normalizeEmail("\tA+Jobs@Mail.JHU.edu ")).toBe("a+jobs@mail.jhu.edu");
	expect(emailDomain("a+jobs@mail.jhu.edu")).toBe("mail.jhu.edu");
});

test("rejects non-ASCII look-alikes", () => {
	for (const bad of ["аdmin@gmail.com", "admin@gmаil.com", "Kate@example.com", "\u00a0a@b.com", "a@例.com"]) {
		expect(normalizeEmail(bad)).toBeNull();
	}
});

test("rejects malformed and overlong", () => {
	for (const bad of [
		"", "a@", "@b.com", "a b@c.com", "a@b", "x".repeat(250) + "@b.com", "a@b..com",
		"a@@b.com", ".a@b.com", "a..b@c.com", "a.@b.com", "a@-b.com", "a@b-.com",
		"a@b_com.org", "a@b.com.", "a\nb@c.com", "x".repeat(65) + "@b.com", "a@" + "b".repeat(64) + ".com",
	]) {
		expect(normalizeEmail(bad)).toBeNull();
	}
});

test("limits the entire address to 254 ASCII characters", () => {
	const address = "a@" + ("b".repeat(62) + ".").repeat(3) + "c".repeat(63);
	expect(normalizeEmail(address)).toBe(address);
	expect(normalizeEmail("x" + address)).toBeNull();
});

test("disposable domains and their subdomains are blocked, relays are not", () => {
	expect(isDisposable("x@mailinator.com")).toBe(true);
	expect(isDisposable("x@sub.mailinator.com")).toBe(true);
	expect(isDisposable("x@deep.sub.MAILINATOR.com")).toBe(true);
	expect(isDisposable("x@mailinator.com.example.org")).toBe(false);
	expect(isDisposable("x@privaterelay.appleid.com")).toBe(false);
	expect(isDisposable("x@gmail.com")).toBe(false);
});

test("suggests common domain typos", () => {
	expect(suggestEmail("a@gmial.com")).toBe("a@gmail.com");
	expect(suggestEmail("a@yaho.com")).toBe("a@yahoo.com");
	expect(suggestEmail("a@outlok.com")).toBe("a@outlook.com");
	expect(suggestEmail("a@hotmial.com")).toBe("a@hotmail.com");
	expect(suggestEmail("a@iclod.com")).toBe("a@icloud.com");
	expect(suggestEmail("a@gmail.com")).toBeNull();
});
