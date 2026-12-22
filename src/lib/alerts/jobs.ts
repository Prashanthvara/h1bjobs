import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AlertsConfig } from "@/lib/alerts/config";
import type { DigestJob } from "@/lib/alerts/types";
import { splitList } from "@/lib/facets";
import { normalizeJobLocations } from "@/lib/jobFilterUtils";
import { normalizeOrgName } from "@/lib/orgName";
import { readAllRows } from "@/lib/siteData";

function normalizeJobRow(row: DigestJob): DigestJob {
	const locations = normalizeJobLocations(row.location);
	const departments = splitList(row.department);
	return {
		...row,
		location: locations.length ? locations : null,
		department: Array.isArray(row.department) ? departments : row.department?.trim() || null,
	};
}

/** Keyed by normalized employer name. Empty on failure: a missing count must not hold back the email. */
async function fetchApprovals(client: SupabaseClient): Promise<Map<string, number>> {
	const { rows, error } = await readAllRows<{ name: string; h1b_approvals: number | null }>((from, to) =>
		client.from("company").select("name, h1b_approvals").order("id").range(from, to)
	);
	if (error !== null) {
		console.error("Could not read H-1B approvals");
		return new Map();
	}
	return new Map(rows.map(({ name, h1b_approvals }) => [normalizeOrgName(name), h1b_approvals ?? 0]));
}

export async function fetchNewJobs(cfg: Pick<AlertsConfig, "supabaseUrl" | "anonKey">, sinceIso: string, untilIso: string): Promise<DigestJob[]> {
	const client = createClient(cfg.supabaseUrl, cfg.anonKey);
	const { rows, error } = await readAllRows<DigestJob>((from, to) =>
		client
			.from("job")
			.select("job_id, org, job_title, location, department, url, job_posting_date, first_seen_at")
			.eq("is_visa", true)
			.gt("first_seen_at", sinceIso)
			.lte("first_seen_at", untilIso)
			.order("first_seen_at", { ascending: false })
			.order("job_id", { ascending: false })
			.range(from, to)
	);
	if (error !== null) throw new Error(error);
	if (!rows.length) return [];

	const approvals = await fetchApprovals(client);
	return rows.map(row => ({
		...normalizeJobRow(row),
		h1b_approvals: approvals.get(normalizeOrgName(row.org)) ?? null,
	}));
}

export async function newestFirstSeen(cfg: Pick<AlertsConfig, "supabaseUrl" | "anonKey">): Promise<string | null> {
	const { data, error } = await createClient(cfg.supabaseUrl, cfg.anonKey)
		.from("job")
		.select("first_seen_at")
		.eq("is_visa", true)
		.order("first_seen_at", { ascending: false, nullsFirst: false })
		.limit(1);
	if (error) throw new Error(error.message);
	return data[0]?.first_seen_at ?? null;
}
