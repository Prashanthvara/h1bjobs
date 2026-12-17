import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Mirrors the `@/*` path in tsconfig.json.
export default defineConfig({
	resolve: {
		alias: {
			// Next.js supplies this guard at build time; tests run outside it.
			"server-only": fileURLToPath(new URL("./src/test/emptyModule.ts", import.meta.url)),
			"@": fileURLToPath(new URL("./src", import.meta.url)),
		},
	},
});
