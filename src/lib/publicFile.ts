import { readFile } from "node:fs/promises";
import path from "node:path";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export async function readPublicFile(file: string): Promise<Buffer> {
	try {
		return await readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "public", file));
	} catch {
		const { env } = await getCloudflareContext({ async: true });
		const response = await env.ASSETS!.fetch(new URL(file, "https://assets.local"));
		if (!response.ok) throw new Error(`Could not read ${file}: HTTP ${response.status}`);
		return Buffer.from(await response.arrayBuffer());
	}
}
