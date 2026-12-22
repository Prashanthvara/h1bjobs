export const COMPANY_COLUMNS = [
	"id", "name", "location", "h1b_approvals", "approvals_year", "website", "careers_url", "linkedin_url",
	"x_url", "instagram_url", "logo_url", "exemptiondetails", "tags", "jobtitles", "department", "source",
] as const;

export const COMPANY_SUMMARY_COLUMNS = ["name", "logo_url"] as const;

type Column = (typeof COMPANY_COLUMNS)[number];

export type Company = Record<Exclude<Column, "h1b_approvals" | "approvals_year" | "jobtitles" | "exemptiondetails">, string> & {
	h1b_approvals: number | null;
	approvals_year: string | null;
	jobtitles: string | null;
	exemptiondetails: string | null;
};
export type CompanySummary = Pick<Company, (typeof COMPANY_SUMMARY_COLUMNS)[number]>;
