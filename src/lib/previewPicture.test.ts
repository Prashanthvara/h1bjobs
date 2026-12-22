import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawPreview, imageType } from "./previewPicture";

vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: async () => ({ env: { ASSETS: { fetch: async () => new Response(null, { status: 404 }) } } }) }));
afterEach(() => vi.restoreAllMocks());

async function draw(logos: string[]) {
	const response = await drawPreview({ name: "Stanford University", count: "92 jobs.", logos, background: "#ECECEF" });
	expect(response.headers.get("content-type")).toBe("image/png");
	const png = Buffer.from(await response.arrayBuffer());
	return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), bytes: png.length };
}

describe("drawPreview", () => {
	it("draws a picture in the size link previews expect", async () => {
		const { width, height, bytes } = await draw(["/logos/stanford-university.png"]);
		expect([width, height]).toEqual([1200, 630]);
		expect(bytes).toBeLessThan(300_000); // WhatsApp ignores larger ones
	});

	it("still draws when a logo is missing", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		expect((await draw(["/logos/nope.png"])).width).toBe(1200);
		expect(log).toHaveBeenCalledOnce();
	});
});

describe("imageType", () => {
	it.each(readdirSync("public/logos"))("can draw %s", (file) => {
		expect(imageType(readFileSync(`public/logos/${file}`))).not.toBeNull();
	});

	it("goes by content, not name", () => {
		expect(imageType(readFileSync("public/logos/stanford-university.png"))).toBe("jpeg");
		expect(imageType(Buffer.from("<svg/>"))).toBeNull();
	});
});
