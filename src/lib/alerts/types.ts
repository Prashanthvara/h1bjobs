export type AlertKind = "all" | "field" | "state" | "employer" | "field_state";

export interface AlertTarget {
	kind: AlertKind;
	value: string; // Landing path, or "" for all jobs
	label: string;
}

export interface SubscriberAlert extends AlertTarget {
	last_cutoff_at: string;
}

export interface DigestJob {
	job_id: string;
	org: string | null;
	job_title: string | null;
	location: string[] | string | null;
	department: string[] | string | null;
	job_posting_date?: string | null;
	h1b_approvals?: number | null; // For the whole employer, not this job
	url: string | null;
	first_seen_at: string;
}

export interface DigestSection {
	label: string;
	pageUrl: string;
	total: number;
	jobs: DigestJob[];
}

export interface Digest {
	sections: DigestSection[];
	total: number;
	shown: number;
}

export interface EmailMessage {
	to: string;
	subject: string;
	html: string;
	text: string;
	headers?: Record<string, string>;
}

export type SendResult =
	| { ok: true; messageId: string | null }
	| { ok: false; retryable: boolean; suppressed: boolean; error: string };
