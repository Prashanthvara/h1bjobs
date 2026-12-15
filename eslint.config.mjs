import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
	...nextVitals,
	...nextTs,
	{
		files: ["src/**/*.tsx"],
		ignores: ["src/components/ExternalLink.tsx"],
		rules: {
			"no-restricted-syntax": [
				"error",
				{ selector: "JSXOpeningElement[name.name='a']", message: "Use ExternalLink for offsite URLs, or Link for our own pages." },
				...[
					"> Literal:not([value=/^\\x2F(?!\\x2F)/])",
					"> JSXExpressionContainer > :not(TemplateLiteral[quasis.0.value.raw=/^\\x2F(?!\\x2F)/])",
				].map((href) => ({
					selector: `JSXOpeningElement[name.name='Link'] > JSXAttribute[name.name='href'] ${href}`,
					message: "Link is for our own pages, with an href starting with \"/\". Use ExternalLink for other URLs.",
				})),
			],
		},
	},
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
