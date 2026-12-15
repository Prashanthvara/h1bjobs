export interface Job {
	job_id: string;
	org: string | null;
	job_title: string | null;
	location: string[] | string | null;
	/** Usually a bare YYYY-MM-DD with no timezone. */
	job_posting_date: string | null;
	url: string | null;
	is_visa: boolean | null;
	keywords: string[] | string | null;
	department: string[] | string | null;
}

export type OrgDateRow = Pick<Job, "org" | "job_posting_date">;

export type JobDateRange = "24h" | "7d" | "30d";

export interface JobFilterState {
	org?: string;
	keyword?: string;
	department?: string;
	dateRange?: JobDateRange;
	/** Prefixed values, e.g. "city:Ann Arbor, MI". */
	locations: string[];
	search: string;
}
