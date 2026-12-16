import { createClient } from "@supabase/supabase-js";
import { COMPANY_COLUMNS, COMPANY_SUMMARY_COLUMNS, type Company, type CompanySummary } from "@/lib/companyTypes";
import type { Job, OrgDateRow } from "@/lib/jobTypes";
import type { LandingJob } from "@/lib/landingPages";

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

/**
 * The newest visa jobs, capped at Supabase's 1000-row default.
 * Both callers must get the same rows, or a company card's job count won't match the list it
 * links to. That is why the query is shared and job_id breaks ties between same-day postings.
 */
async function fetchJobRows<K extends keyof Job>(columns: readonly K[]): Rows<Pick<Job, K>> {
	const { data, error } = await getClient()
		.from("job")
		.select(columns.join(", "))
		.eq("is_visa", true)
		.order("job_posting_date", { ascending: false })
		.order("job_id", { ascending: false });
	return { rows: (data ?? []) as unknown as Pick<Job, K>[], error: error?.message ?? null };
}

// Every home page visitor downloads these columns. Leaving out a Job field is a type error.
const JOB_COLUMNS = [
	"job_id", "org", "job_title", "location", "job_posting_date", "url", "is_visa", "keywords", "department",
] as const;

export const fetchVisaJobs = (): Rows<Job> => fetchJobRows(JOB_COLUMNS);
export const fetchVisaJobOrgDates = (): Rows<OrgDateRow> => fetchJobRows(["org", "job_posting_date"]);

const MAX_ROWS = 1000;

/** Supabase returns at most 1000 rows per request without saying it stopped, so this asks until a batch comes up short. */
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

/** Every visa job from the last 30 days, unlike fetchVisaJobs, which stops at the newest 1000. */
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
/** Just enough to work out which landing pages exist. */
export const fetchRecentLandingJobs = (): Rows<LandingJob> => fetchRecentRows(["org", "department", "location"]);

/** First day of the 30-day window. Must match the "30d" range in filterJobsByDateRange. */
export function getThirtyDayCutoff(now = new Date()): string {
	const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
	const pad = (part: number) => String(part).padStart(2, "0");
	return `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
}

/** Counts in the database, so it isn't limited to 1000. null means the query failed, not zero. */
export async function fetchVisaJobCount(): Promise<{ count: number | null; error: string | null }> {
	const { count, error } = await getClient()
		.from("job")
		.select("job_id", { count: "exact", head: true })
		.eq("is_visa", true)
		.gte("job_posting_date", getThirtyDayCutoff());
	return { count: error ? null : count, error: error?.message ?? null };
}
