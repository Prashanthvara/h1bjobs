#!/usr/bin/env node
// Lists companies whose name matches no job's employer, and employers that match no company.
// A near-identical pair across the two lists is a spelling mismatch worth fixing.
// Usage: npm run check:orgs

import { createClient } from "@supabase/supabase-js";
import { normalizeOrgName } from "../src/lib/orgName.ts";
import { daysBefore, getToday } from "../src/lib/today.ts";
import { fail, required } from "./env.mjs";

const supabase = createClient(required("SUPABASE_URL"), required("SUPABASE_ANON_KEY"));

const { data: companies, error: companyError } = await supabase.from("company").select("id, name");
if (companyError) fail(`company query failed: ${companyError.message}`);

// Same rows the site counts: see fetchRecentRows in src/lib/siteData.ts, which plain Node can't import.
const MAX_ROWS = 1000; // the most Supabase returns per request
const cutoff = daysBefore(getToday(), 29);
const jobs = [];
for (let from = 0; from === jobs.length; from += MAX_ROWS) {
    const { data, error } = await supabase
        .from("job")
        .select("org")
        .eq("is_visa", true)
        .gte("job_posting_date", cutoff)
        .order("job_posting_date", { ascending: false })
        .order("job_id", { ascending: false })
        .range(from, from + MAX_ROWS - 1);
    if (error) fail(`job query failed: ${error.message}`);
    jobs.push(...data);
}

const orgCounts = new Map();
for (const { org } of jobs) {
    const key = normalizeOrgName(org);
    if (key) orgCounts.set(key, (orgCounts.get(key) ?? 0) + 1);
}

const companyKeys = new Set(companies.map((company) => normalizeOrgName(company.name)));
const unmatched = companies.map((company) => company.name).filter((name) => !orgCounts.has(normalizeOrgName(name)));
const orphans = [...orgCounts].filter(([key]) => !companyKeys.has(key)).sort((a, b) => b[1] - a[1]).slice(0, 20);

console.log(
    `${companies.length - unmatched.length} of ${companies.length} companies matched at least one job ` +
        `(over ${jobs.length} job rows).\n`
);
if (unmatched.length > 0) {
    console.log("Companies with no matching job.org value:");
    for (const name of unmatched.sort((a, b) => a.localeCompare(b))) console.log(`  ${name}`);
    console.log("");
}
if (orphans.length > 0) {
    console.log("Top job.org values matching no company (candidates for a near-miss spelling):");
    for (const [key, count] of orphans) console.log(`  ${String(count).padStart(5)}  ${key}`);
}
