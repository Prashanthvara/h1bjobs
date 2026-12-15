#!/usr/bin/env node
// Purges the cached pages, then checks that the regenerated ones match Supabase.
// Exits 1 on any failure, including a purge that succeeds without changing the pages.
// Usage: npm run revalidate [-- https://some-preview.example]
// Needs REVALIDATE_SECRET, SUPABASE_URL, and SUPABASE_ANON_KEY.

import { setTimeout as sleep } from "node:timers/promises";
import { fail, required } from "./env.mjs";

const VERIFY_ATTEMPTS = 3;
const VERIFY_DELAY_MS = 4000;

const trimSlashes = (url) => url.replace(/\/+$/, "");
const siteUrl = trimSlashes(process.argv[2] || process.env.NEXT_PUBLIC_SITE_URL || "https://h1bcapexemptjobs.com");
const secret = required("REVALIDATE_SECRET");
const supabaseUrl = trimSlashes(required("SUPABASE_URL"));
const supabaseKey = required("SUPABASE_ANON_KEY");

async function request(url, init) {
    const label = `${init?.method ?? "GET"} ${url}`;
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(60_000), ...init });
        const text = await res.text();
        if (!res.ok) fail(`revalidate: ${label} returned HTTP ${res.status}: ${text.slice(0, 200)}`);
        return text;
    } catch (err) {
        fail(`revalidate: ${label} failed: ${err.message}`);
    }
}

async function requestJson(url, init) {
    const text = await request(url, init);
    try {
        return JSON.parse(text);
    } catch {
        fail(`revalidate: ${url} returned non-JSON: ${text.slice(0, 200)}`);
    }
}

const supabase = (path) =>
    requestJson(`${supabaseUrl}/rest/v1/${path}`, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
    });

async function expectedState() {
    const companies = await supabase("company?select=name");
    const [newest] = await supabase(
        "job?select=job_posting_date&is_visa=eq.true&order=job_posting_date.desc&limit=1"
    );
    return { companies: companies.length, newestJob: newest?.job_posting_date ?? null };
}

// Reads the data embedded in each page rather than its markup, so restyling can't break this.
async function siteState() {
    const home = await request(`${siteUrl}/`);
    const companies = await request(`${siteUrl}/companies`);
    const dates = [...home.matchAll(/job_posting_date[^0-9]{0,12}(\d{4}-\d{2}-\d{2})/g)].map((match) => match[1]);
    return { companies: (companies.match(/logo_url/g) ?? []).length, newestJob: dates.sort().at(-1) ?? null };
}

const describe = ({ companies, newestJob }) => `${companies} companies, newest job ${newestJob}`;

console.log(`Revalidating ${siteUrl} …`);
const expected = await expectedState();

const purge = await requestJson(`${siteUrl}/api/revalidate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
});
if (purge.revalidated !== true) fail(`revalidate: purge rejected: ${JSON.stringify(purge)}`);
console.log(`Purged ${siteUrl} (at ${purge.at ?? "unknown"})`);

// The first request can still get the old page while the new one is being built.
for (let attempt = 1; ; attempt++) {
    const actual = await siteState();
    if (actual.companies === expected.companies && actual.newestJob === expected.newestJob) {
        console.log(`Verified: ${describe(actual)}.`);
        break;
    }
    if (attempt === VERIFY_ATTEMPTS) {
        fail(
            `revalidate: purge reported success but the page still does not match Supabase.\n` +
                `  site:     ${describe(actual)}\n  supabase: ${describe(expected)}\n` +
                `Check the NEXT_INC_CACHE_KV and NEXT_TAG_CACHE_D1 bindings in wrangler.jsonc.`
        );
    }
    console.log(`Attempt ${attempt}: site has ${describe(actual)}; Supabase has ${describe(expected)}. Retrying …`);
    await sleep(VERIFY_DELAY_MS);
}
