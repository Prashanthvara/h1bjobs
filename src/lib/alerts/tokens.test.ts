import { expect, test } from "vitest";
import {
	hashToken,
	newConfirmToken,
	signManageToken,
	signUnsubscribeToken,
	verifyManageToken,
	verifyUnsubscribeToken,
} from "@/lib/alerts/tokens";

test("confirm token hash is sha256 hex of the token", async () => {
	const { token, hash } = await newConfirmToken();
	expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
	expect((await newConfirmToken()).token).not.toBe(token);
	expect(hash).toMatch(/^[0-9a-f]{64}$/);
	expect(await hashToken(token)).toBe(hash);
	expect(await hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("manage token round-trips and expires", async () => {
	const token = await signManageToken("sub-1", "k", 1000);
	const expiry = 1000 + 60 * 86400;
	expect(token).toMatch(/^m\.sub-1\.5185000\.[A-Za-z0-9_-]{43}$/);
	expect(await verifyManageToken(token, "k", 1000)).toBe("sub-1");
	expect(await verifyManageToken(token, "k", expiry - 1)).toBe("sub-1");
	expect(await verifyManageToken(token, "k", expiry)).toBeNull();
	expect(await verifyManageToken(token, "k", expiry + 1)).toBeNull();
});

test("custom manage TTL is signed", async () => {
	const token = await signManageToken("sub-1", "k", 1000, 10);
	expect(await verifyManageToken(token, "k", 1009)).toBe("sub-1");
	expect(await verifyManageToken(token, "k", 1010)).toBeNull();
	expect(await verifyManageToken(token.replace(".1010.", ".2010."), "k", 1000)).toBeNull();
});

test("tampered or wrong-kind tokens fail", async () => {
	const manage = await signManageToken("sub-1", "k", 1000);
	const unsubscribe = await signUnsubscribeToken("sub-1", "k");
	expect(await verifyManageToken(manage.replace("sub-1", "sub-2"), "k", 1000)).toBeNull();
	expect(await verifyManageToken(manage, "other", 1000)).toBeNull();
	expect(await verifyUnsubscribeToken(manage, "k")).toBeNull();
	expect(await verifyManageToken(unsubscribe, "k", 1000)).toBeNull();
	expect(await verifyUnsubscribeToken(unsubscribe.replace("sub-1", "sub-2"), "k")).toBeNull();
	expect(await verifyUnsubscribeToken(unsubscribe, "other")).toBeNull();
});

test("malformed tokens return null", async () => {
	const token = await signUnsubscribeToken("sub-1", "k");
	for (const bad of ["", "m..2000.bad", "m.sub-1.NaN.!", "u.sub-1.!", token + ".extra", token + "="]) {
		expect(await verifyManageToken(bad, "k", 1000)).toBeNull();
		expect(await verifyUnsubscribeToken(bad, "k")).toBeNull();
	}
});

test("unsubscribe token never expires", async () => {
	const token = await signUnsubscribeToken("sub-1", "k");
	expect(token).toMatch(/^u\.sub-1\.[A-Za-z0-9_-]{43}$/);
	expect(await verifyUnsubscribeToken(token, "k")).toBe("sub-1");
});
