import { createClient } from "@supabase/supabase-js";
import type { AlertsConfig } from "@/lib/alerts/config";
import type { DigestJob } from "@/lib/alerts/types";
import { readAllRows } from "@/lib/siteData";

export async function fetchNewJobs(cfg: AlertsConfig, sinceIso: string, untilIso: string): Promise<DigestJob[]> {
	const client = createClient(cfg.supabaseUrl, cfg.anonKey);
	const { rows, error } = await readAllRows<DigestJob>((from, to) =>
		client
			.from("job")
			.select("job_id, org, job_title, location, department, url, first_seen_at")
			.eq("is_visa", true)
			.gt("first_seen_at", sinceIso)
			.lte("first_seen_at", untilIso)
			.order("first_seen_at", { ascending: false })
			.order("job_id", { ascending: false })
			.range(from, to)
	);
	if (error !== null) throw new Error(error);
	return rows;
}

export async function newestFirstSeen(cfg: AlertsConfig): Promise<string | null> {
	const { data, error } = await createClient(cfg.supabaseUrl, cfg.anonKey)
		.from("job")
		.select("first_seen_at")
		.eq("is_visa", true)
		.order("first_seen_at", { ascending: false, nullsFirst: false })
		.limit(1);
	if (error) throw new Error(error.message);
	return data[0]?.first_seen_at ?? null;
}
