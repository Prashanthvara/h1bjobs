import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { countLabel, SITE_NAME } from "./copy";

const SRC = fileURLToPath(new URL("..", import.meta.url));

/** The wrong word, and what to write instead. */
const RULES: Array<[RegExp, string]> = [
	[/\bH1Bs?\b/i, "H-1B"],
	[/\bcompan(y|ies)\b/i, "employer(s)"],
	[/\bdepartments?\b/i, "field(s)"],
	[/is_visa/, "plain words"],
];

/** Right as they are: the site's own name, and an ordinary use of "company". */
const ALLOWED_PHRASES = [SITE_NAME, "private company"];

/** Code that looks like text. Each is matched against the whole attribute or property. */
const ALLOWED_CODE = new Set([
	'active="companies"', // which ExploreTabs tab is current, never shown
	'short_name: "H1B Jobs"', // the site's name in manifest.ts, where the full one doesn't fit
	'department: "departments"', // filter key to the name stored in the visitor's affinity profile
]);

/** Messages for developers: console calls and thrown errors. */
function isLogged(node: ts.Node): boolean {
	for (let up = node.parent; up && !ts.isBlock(up); up = up.parent) {
		if (ts.isCallExpression(up) && up.expression.getText().startsWith("console.")) return true;
		if (ts.isNewExpression(up) && up.expression.getText() === "Error") return true;
	}
	return false;
}

/** Import paths, types, addresses, logs, and one-word keys such as bind("department") or "companies" as const. */
function isCode(node: ts.Node, text: string) {
	const parent = node.parent;
	if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isLiteralTypeNode(parent)) return true;
	if (/^(\/|https?:)\S*$/.test(text) || isLogged(node)) return true;
	const isKey = /^[a-z_]+$/.test(text) && (ts.isCallExpression(parent) || ts.isAsExpression(parent));
	return isKey || ALLOWED_CODE.has(parent.getText());
}

/** Every mistake in the JSX text and string literals of a source file, as "file:line wording (use …)". */
function findBadWords(file: string, source: string) {
	const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
	const found: string[] = [];

	const visit = (node: ts.Node) => {
		if (ts.isJsxText(node) || ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) {
			const text = node.text.replace(/\s+/g, " ").trim();
			const checked = ALLOWED_PHRASES.reduce((rest, phrase) => rest.replaceAll(phrase, ""), text);
			for (const [pattern, instead] of RULES) {
				if (!pattern.test(checked) || isCode(node, text)) continue;
				const { line } = tree.getLineAndCharacterOfPosition(node.getStart());
				found.push(`${file}:${line + 1} "${text.slice(0, 70)}" (use ${instead})`);
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(tree);
	return found;
}

describe("wording on the site", () => {
	it("says H-1B, employer and field, and shows no internal names", () => {
		const files = ["app", "components"]
			.flatMap((dir) => readdirSync(path.join(SRC, dir), { recursive: true, encoding: "utf8" }).map((name) => path.join(dir, name)))
			.filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
			.concat("lib/copy.ts", "lib/sharedMetadata.ts");

		expect(files.length).toBeGreaterThan(30);
		expect(files.flatMap((file) => findBadWords(file, readFileSync(path.join(SRC, file), "utf8")))).toEqual([]);
	});

	it("catches the mistake in text, attributes and templates, but not in code", () => {
		const wrong = [
			"<p>H1B Approvals</p>",
			'<a aria-label="Visit company\'s website" />',
			'<Combobox placeholder="Department" />',
			'<FilterBar subject="companies" />',
			"const summary = `${count} companies`;",
			"<span>is_visa</span>",
			"<h1>H1B Jobs</h1>",
		];
		for (const source of wrong) expect(findBadWords("x.tsx", source), source).toHaveLength(1);

		const fine = [
			'import { x } from "@/lib/companies";',
			'type Tab = "jobs" | "companies";',
			'const tab = { key: "companies" as const, href: "/companies" };',
			'bind("department");',
			"console.error(`companies query failed: ${error}`);",
			"throw new Error(`Refusing to cache the companies route: ${error}`);",
			'const url = "https://h1bcapexemptjobs.com";',
			'const manifest = { short_name: "H1B Jobs" };',
			"<p>Can I move to a private company later?</p>",
			"<p>H1B Cap Exempt Jobs lists H-1BVisaJobs.</p>",
		];
		for (const source of fine) expect(findBadWords("x.tsx", source), source).toEqual([]);
	});
});

describe("countLabel", () => {
	it("picks the singular or plural and groups thousands", () => {
		expect(countLabel(1, "job", "jobs")).toBe("1 job");
		expect(countLabel(0, "job", "jobs")).toBe("0 jobs");
		expect(countLabel(1758, "job", "jobs")).toBe("1,758 jobs");
	});
});
