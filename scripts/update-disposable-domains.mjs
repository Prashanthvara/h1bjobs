#!/usr/bin/env node
import { writeFile } from "node:fs/promises";

const source = "https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf";
const target = new URL("../src/lib/alerts/disposableDomains.ts", import.meta.url);

const response = await fetch(source);
if (!response.ok) throw new Error(`Blocklist download failed (HTTP ${response.status})`);

const domains = new Set();
for (const line of (await response.text()).split("\n")) {
    const domain = line.split("#", 1)[0].trim().toLowerCase();
    if (!domain) continue;
    if (!domain.includes(".") || /\s|[<>]/.test(domain)) {
        throw new Error(`Unexpected blocklist entry: ${domain}`);
    }
    domains.add(domain);
}
if (!domains.size) throw new Error("Empty blocklist");

const date = new Date().toISOString().slice(0, 10);
const contents = [
    `// Source (CC0): ${source}`,
    `// Generated ${date} by scripts/update-disposable-domains.mjs. Do not edit directly.`,
    "export const DISPOSABLE_DOMAINS: ReadonlySet<string> = new Set([",
    ...[...domains].sort().map((domain) => `\t${JSON.stringify(domain)},`),
    "]);",
    "",
].join("\n");

await writeFile(target, contents);
console.log(`Wrote ${domains.size} disposable domains to ${target.pathname}`);
