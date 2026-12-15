#!/usr/bin/env node
// Checks that every sponsored listing is still open on Mercor. Exits 1 if any is not.
// Usage: npm run check:sponsored

import { SPONSORED_JOBS } from "../src/lib/sponsoredJobs.ts";

/** Returns why the listing is dead, or its live title and rate. */
async function check(id) {
    let html;
    try {
        const res = await fetch(`https://work.mercor.com/jobs/${id}`, { signal: AbortSignal.timeout(30_000) });
        if (!res.ok) return { reason: `HTTP ${res.status}` };
        html = await res.text();
    } catch (err) {
        return { reason: `fetch failed: ${err.message}` };
    }

    const data = html.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)?.[1];
    if (!data) return { reason: "no __NEXT_DATA__ (page shape changed?)" };

    let role;
    try {
        role = JSON.parse(data)?.props?.pageProps?.role;
    } catch {
        return { reason: "__NEXT_DATA__ was not valid JSON" };
    }
    if (!role) return { reason: "listing not found in payload" };
    if (role.deletedAt) return { reason: "deleted" };
    if (role.status !== "active") return { reason: `status=${role.status}` };
    // Closed listings keep status "active"; this flag is the real signal.
    if (role.disableApplications) return { reason: "applications closed" };

    const rate = role.rateMin != null ? `$${role.rateMin}-$${role.rateMax}/hr` : "rate n/a";
    return { live: `${role.title} — ${rate}` };
}

const results = await Promise.all(SPONSORED_JOBS.map(async ({ id, title }) => ({ id, title, ...(await check(id)) })));
const dead = results.filter((result) => result.reason);

for (const { id, title, live, reason } of results) {
    console.log(reason ? `  DEAD  ${title}\n          ${reason}  (${id})` : `  live  ${title}\n          ${live}`);
}
console.log(`\n${results.length - dead.length}/${results.length} sponsored listings live.`);

if (dead.length > 0) {
    console.error(
        `\n${dead.length} dead listing(s). Replace them in src/lib/sponsoredJobs.ts.\n` +
            `Find live ones: https://work.mercor.com/explore`
    );
    process.exit(1);
}
