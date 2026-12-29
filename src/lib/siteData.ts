import { createClient } from "@supabase/supabase-js";
import { COMPANY_COLUMNS, COMPANY_SUMMARY_COLUMNS, type Company, type CompanySummary } from "@/lib/companyTypes";
import type { Job, OrgDateRow } from "@/lib/jobTypes";
import type { LandingJob } from "@/lib/landingPages";
import { daysBefore, getToday } from "@/lib/today";

type Rows<T> = Promise<{ rows: T[]; error: string | null }>;

function getClient() {
	const url = process.env.SUPABASE_URL;
	const key = process.env.SUPABASE_ANON_KEY;
	if (!url || !key) throw new Error("Supabase credentials are missing. Add SUPABASE_URL and SUPABASE_ANON_KEY.");
	return createClient(url, key);
}

async function fetchCompanyRows<T>(columns: readonly string[]): Rows<T> {
	const { data, error } = await getClient()
		.from("company")
		.select(columns.join(", "))
		.order("h1b_approvals", { ascending: false });
	return { rows: (data ?? []) as T[], error: error?.message ?? null };
}

export const fetchCompanies = () => fetchCompanyRows<Company>(COMPANY_COLUMNS);
export const fetchCompanySummaries = () => fetchCompanyRows<CompanySummary>(COMPANY_SUMMARY_COLUMNS);

const JOB_COLUMNS = [
	"job_id", "org", "job_title", "location", "job_posting_date", "url", "is_visa", "keywords", "department",
] as const;

const MAX_ROWS = 1000;

export async function readAllRows<T>(
	read: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>
): Rows<T> {
	const rows: T[] = [];
	for (let from = 0; ; from += MAX_ROWS) {
		const { data, error } = await read(from, from + MAX_ROWS - 1);
		if (error) return { rows: [], error: error.message };
		const batch = (data ?? []) as T[];
		rows.push(...batch);
		if (batch.length < MAX_ROWS) return { rows, error: null };
	}
}

function fetchRecentRows<K extends keyof Job>(columns: readonly K[]): Rows<Pick<Job, K>> {
	const client = getClient();
	const cutoff = getThirtyDayCutoff();
	return readAllRows((from, to) =>
		client
			.from("job")
			.select(columns.join(", "))
			.eq("is_visa", true)
			.gte("job_posting_date", cutoff)
			.order("job_posting_date", { ascending: false })
			.order("job_id", { ascending: false })
			.range(from, to)
	);
}

export const fetchRecentVisaJobs = (): Rows<Job> => fetchRecentRows(JOB_COLUMNS);
export const fetchRecentJobOrgDates = (): Rows<OrgDateRow> => fetchRecentRows(["org", "job_posting_date"]);
export const fetchRecentLandingJobs = (): Rows<LandingJob & OrgDateRow> =>
	fetchRecentRows(["org", "department", "location", "job_posting_date"]);

export const getThirtyDayCutoff = () => daysBefore(getToday(), 29);

export async function fetchVisaJobCount(): Promise<{ count: number | null; error: string | null }> {
	const { count, error } = await getClient()
		.from("job")
		.select("job_id", { count: "exact", head: true })
		.eq("is_visa", true)
		.gte("job_posting_date", getThirtyDayCutoff());
	return { count: error ? null : count, error: error?.message ?? null };
}
