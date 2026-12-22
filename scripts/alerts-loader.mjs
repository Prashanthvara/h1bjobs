// Loads TypeScript modules from src/ using the already-installed esbuild package,
// bundled in memory so offline preview scripts exercise the real buildDigest/digestEmail
// code without extra dependencies or temporary files on disk.

import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let cachedAlertsModules;

export async function loadAlertsModules(repoRoot = DEFAULT_ROOT) {
	if (repoRoot === DEFAULT_ROOT && cachedAlertsModules) return cachedAlertsModules;

	const srcDir = path.join(repoRoot, "src");
	const entry = [
		'export * as digestModule from "@/lib/alerts/digest";',
		'export { buildDigest, subjectFor } from "@/lib/alerts/digest";',
		'export { digestEmail, confirmationEmail, founderEmail, FROM, POSTAL_ADDRESS } from "@/lib/alerts/templates";',
		'export { matchesAlert, labelFor, pageUrl } from "@/lib/alerts/target";',
	].join("\n");

	const result = await build({
		stdin: {
			contents: entry,
			resolveDir: repoRoot,
			sourcefile: "alerts-loader-entry.ts",
			loader: "ts",
		},
		bundle: true,
		format: "esm",
		platform: "node",
		target: "node22",
		write: false,
		alias: { "@": srcDir },
		logLevel: "silent",
	});

	const output = result.outputFiles[0];
	if (!output) throw new Error("esbuild produced no output for alerts modules");

	const encoded = Buffer.from(output.contents).toString("base64");
	const mod = await import(`data:text/javascript;base64,${encoded}`);
	if (repoRoot === DEFAULT_ROOT) cachedAlertsModules = mod;
	return mod;
}
