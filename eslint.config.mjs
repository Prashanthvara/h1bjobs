import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
	...nextVitals,
	...nextTs,
	globalIgnores([
		".next/**",
		".open-next/**",
		".wrangler/**",
		".claude/**",
		".gstack/**",
		".superpowers/**",
		".playwright-mcp/**",
		"docs/**",
		"next-env.d.ts",
	]),
]);

export default eslintConfig;
