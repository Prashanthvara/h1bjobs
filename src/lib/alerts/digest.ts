import { matchesAlert, pageUrl } from "@/lib/alerts/target";
import type { Digest, DigestJob, DigestSection, SubscriberAlert } from "@/lib/alerts/types";
import { splitList } from "@/lib/facets";
import { normalizeJobLocations } from "@/lib/jobFilterUtils";
import { DEFAULT_RANKING_WEIGHTS, rankJobs, type RankJobsOptions } from "@/lib/jobRanking";
import { normalizeOrgName } from "@/lib/orgName";
import { safeHref } from "@/lib/safeHref";

export interface DigestExclusionCounts {
	invalid_timestamp: number;
	invalid_url: number;
	missing_title: number;
	duplicate_id: number;
	duplicate_posting: number;
}

export interface DigestReport {
	digest: Digest;
	excluded: DigestExclusionCounts;
}


interface NormalizedCandidate {
	job: DigestJob;
	seen: number;
	urlKey: string;
	postingKey: string;
}

const OTHER_NEW_JOBS_LABEL = "Other new jobs";
const SUBJECT_LIMIT = 80;

const PLACEHOLDER_TITLES = new Set([
	"job",
	"job title",
	"job title not listed",
	"untitled",
	"n/a",
	"na",
	"none",
	"unknown",
	"tbd",
	"-",
	"—",
	"...",
]);

function compareText(a: string, b: string): number {
	if (a === b) return 0;
	return a < b ? -1 : 1;
}

function normalizeIsoForParse(iso: string): string {
	// Postgres text output may use a space separator and short UTC offset (+00 / -05).
	return iso
		.trim()
		.replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})/, "$1T$2")
		.replace(/([+-]\d{2})$/, "$1:00");
}

// Date.parse handles timezone offsets but drops the last three digits of a Postgres timestamp.
export function microseconds(iso: string): number {
	if (!iso) return NaN;
	const normalized = normalizeIsoForParse(iso);
	const ms = Date.parse(normalized);
	if (Number.isNaN(ms)) return NaN;
	const extra = normalized.match(/\.\d{3}(\d{1,3})/)?.[1] ?? "";
	return ms * 1000 + Number(extra.padEnd(3, "0"));
}

export function actionableUrl(url: string | null | undefined): string {
	const href = safeHref(url);
	if (!/^https?:\/\//i.test(href)) return "";
	try {
		const parsed = new URL(href);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
		if (!parsed.hostname) return "";
		return href;
	} catch {
		return "";
	}
}

export function meaningfulTitle(title: string | null | undefined): string {
	const clean = (title ?? "").replace(/\s+/g, " ").trim();
	if (!clean) return "";
	if (PLACEHOLDER_TITLES.has(clean.toLowerCase())) return "";
	if (!/[\p{L}\p{N}]/u.test(clean)) return "";
	return clean;
}

function canonicalUrlKey(url: string): string {
	try {
		const parsed = new URL(url);
		parsed.hash = "";
		return parsed.toString();
	} catch {
		return url;
	}
}

function normalizeCandidateJob(job: DigestJob, title: string, url: string): DigestJob {
	const locations = normalizeJobLocations(job.location);
	const departments = splitList(job.department);
	const cleanOrg = job.org?.replace(/\s+/g, " ").trim() || null;
	const nextLocation = locations.length ? locations : null;
	const nextDepartment = Array.isArray(job.department) ? departments : job.department?.trim() || null;

	const sameLocation =
		nextLocation === job.location ||
		(Array.isArray(job.location) &&
			Array.isArray(nextLocation) &&
			job.location.length === nextLocation.length &&
			job.location.every((item, idx) => item === nextLocation[idx]));

	if (
		title === job.job_title &&
		url === job.url &&
		cleanOrg === job.org &&
		sameLocation &&
		nextDepartment === job.department
	) {
		return job;
	}

	return {
		...job,
		job_title: title,
		url,
		org: cleanOrg,
		location: nextLocation,
		department: nextDepartment,
	};
}

function preferCandidate(current: NormalizedCandidate, incoming: NormalizedCandidate): NormalizedCandidate {
	if (incoming.seen !== current.seen) {
		return incoming.seen > current.seen ? incoming : current;
	}
	const currentDate = current.job.job_posting_date ? Date.parse(current.job.job_posting_date) : NaN;
	const incomingDate = incoming.job.job_posting_date ? Date.parse(incoming.job.job_posting_date) : NaN;
	const currentValid = !Number.isNaN(currentDate);
	const incomingValid = !Number.isNaN(incomingDate);
	if (incomingValid !== currentValid) return incomingValid ? incoming : current;
	if (incomingValid && currentValid && incomingDate !== currentDate) {
		return incomingDate > currentDate ? incoming : current;
	}
	const byId = compareText(incoming.job.job_id, current.job.job_id);
	if (byId !== 0) return byId > 0 ? incoming : current;
	const byUrl = compareText(incoming.urlKey, current.urlKey);
	if (byUrl !== 0) return byUrl > 0 ? incoming : current;
	return compareText(incoming.postingKey, current.postingKey) > 0 ? incoming : current;
}

function prepareCandidates(jobs: DigestJob[]): { candidates: NormalizedCandidate[]; excluded: DigestExclusionCounts } {
	const excluded: DigestExclusionCounts = {
		invalid_timestamp: 0,
		invalid_url: 0,
		missing_title: 0,
		duplicate_id: 0,
		duplicate_posting: 0,
	};

	const byId = new Map<string, NormalizedCandidate>();
	for (const raw of jobs) {
		const seen = microseconds(raw.first_seen_at);
		if (!Number.isFinite(seen)) {
			excluded.invalid_timestamp++;
			continue;
		}
		const url = actionableUrl(raw.url);
		if (!url) {
			excluded.invalid_url++;
			continue;
		}
		const title = meaningfulTitle(raw.job_title);
		if (!title) {
			excluded.missing_title++;
			continue;
		}
		const job = normalizeCandidateJob(raw, title, url);
		const urlKey = canonicalUrlKey(url);
		const postingKey = [urlKey, normalizeOrgName(job.org), title.toLowerCase()].join("\u0000");
		const candidate: NormalizedCandidate = { job, seen, urlKey, postingKey };

		const existing = byId.get(job.job_id);
		if (existing) {
			excluded.duplicate_id++;
			byId.set(job.job_id, preferCandidate(existing, candidate));
		} else {
			byId.set(job.job_id, candidate);
		}
	}

	const byPosting = new Map<string, NormalizedCandidate>();
	for (const candidate of byId.values()) {
		const existing = byPosting.get(candidate.postingKey);
		if (existing) {
			excluded.duplicate_posting++;
			byPosting.set(candidate.postingKey, preferCandidate(existing, candidate));
		} else {
			byPosting.set(candidate.postingKey, candidate);
		}
	}

	return { candidates: [...byPosting.values()], excluded };
}

function alertSpecificity(kind: string): number {
	switch (kind) {
		case "field_state": return 4;
		case "employer": return 3;
		case "field":
		case "state": return 2;
		case "all": return 1;
		default: return 0;
	}
}

function normalizeAlerts(alerts: SubscriberAlert[]): SubscriberAlert[] {
	const deduped = new Map<string, SubscriberAlert>();
	for (const alert of alerts) {
		const key = `${alert.kind}\u0000${alert.value}`;
		const existing = deduped.get(key);
		if (!existing) {
			deduped.set(key, alert);
			continue;
		}
		const nextCutoff = microseconds(alert.last_cutoff_at);
		const prevCutoff = microseconds(existing.last_cutoff_at);
		if (Number.isFinite(nextCutoff) && (!Number.isFinite(prevCutoff) || nextCutoff < prevCutoff)) {
			deduped.set(key, alert);
		}
	}

	return [...deduped.values()].sort((a, b) => {
		const bySpecificity = alertSpecificity(b.kind) - alertSpecificity(a.kind);
		if (bySpecificity !== 0) return bySpecificity;
		const byKind = compareText(a.kind, b.kind);
		if (byKind !== 0) return byKind;
		const byValue = compareText(a.value, b.value);
		if (byValue !== 0) return byValue;
		return compareText(a.label, b.label);
	});
}

function rankingOptionsForKind(kind: string): Pick<RankJobsOptions<DigestJob>, "orgPenalty" | "deptPenalty"> {
	return {
		orgPenalty: kind === "employer" ? 0 : DEFAULT_RANKING_WEIGHTS.orgPenalty,
		deptPenalty: kind === "field" || kind === "field_state" ? 0 : DEFAULT_RANKING_WEIGHTS.deptPenalty,
	};
}

export function buildDigestReport(alerts: SubscriberAlert[], jobs: DigestJob[], siteUrl: string): DigestReport {
	return selectDigest(alerts, prepareCandidates(jobs), siteUrl);
}

// A run shares one frozen job window. Cache only matched content, never personal links.
export function createDigestBuilder(jobs: DigestJob[], siteUrl: string) {
	const prepared = prepareCandidates(jobs);
	const cache = new Map<string, Digest>();
	return {
		excluded: prepared.excluded,
		build(alerts: SubscriberAlert[]) {
			const key = JSON.stringify(alerts);
			const hit = cache.get(key);
			if (hit) return hit;
			const { digest } = selectDigest(alerts, prepared, siteUrl);
			if (cache.size < 256) cache.set(key, digest);
			return digest;
		},
	};
}

function selectDigest(alerts: SubscriberAlert[], { candidates, excluded }: ReturnType<typeof prepareCandidates>, siteUrl: string): DigestReport {
	const orderedAlerts = normalizeAlerts(alerts);
	const claimed = new Set<string>();
	const groups: { alert: SubscriberAlert; section: DigestSection; matches: DigestJob[] }[] = [];
	let total = 0;

	for (const alert of orderedAlerts) {
		const cutoff = microseconds(alert.last_cutoff_at);
		if (!Number.isFinite(cutoff)) continue;
		const matches: DigestJob[] = [];
		for (const { job, seen } of candidates) {
			if (seen > cutoff && !claimed.has(job.job_id) && matchesAlert(alert, job)) {
				claimed.add(job.job_id);
				matches.push(job);
			}
		}
		if (!matches.length) continue;

		total += matches.length;
		const section: DigestSection = {
			label: alert.label,
			pageUrl: pageUrl(siteUrl, alert.kind, alert.value),
			total: matches.length,
			jobs: [],
		};
		groups.push({ alert, section, matches });
	}

	if (!groups.length) {
		return { digest: { sections: [], total: 0, shown: 0 }, excluded };
	}

	if (groups.length > 1) {
		for (const group of groups) {
			if (group.alert.kind === "all") {
				group.section.label = OTHER_NEW_JOBS_LABEL;
			}
		}
	}

	const limit = Math.min(total, orderedAlerts.length >= 2 ? 10 : 8);
	// Each nonempty section gets at least one early slot, so none can take more than this.
	const maxPerSection = Math.max(1, limit - (groups.length - 1));
	const rankedGroups = groups.map(({ section, matches, alert }) => ({
		section,
		ranked: rankJobs(matches, { ...rankingOptionsForKind(alert.kind), limit: maxPerSection }),
	}));

	let shown = 0;
	for (let round = 0; shown < limit; round++) {
		let placedInRound = false;
		for (const { section, ranked } of rankedGroups) {
			const job = ranked[round];
			if (!job) continue;
			section.jobs.push(job);
			shown++;
			placedInRound = true;
			if (shown === limit) break;
		}
		if (!placedInRound) break;
	}

	return {
		digest: { sections: rankedGroups.map(({ section }) => section), total, shown },
		excluded,
	};
}

export function buildDigest(alerts: SubscriberAlert[], jobs: DigestJob[], siteUrl: string): Digest {
	return buildDigestReport(alerts, jobs, siteUrl).digest;
}

function shorten(text: string, limit: number): string {
	if (text.length <= limit) return text;
	const start = text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
	return start + "…";
}

export function countLabel(count: number, label: string): string {
	const trimmed = label.trim();
	if (!trimmed || trimmed === "jobs" || trimmed === "all jobs" || trimmed === OTHER_NEW_JOBS_LABEL) {
		return count === 1 ? "job" : "jobs";
	}
	if (count === 1) {
		return trimmed.replace(/\bjobs\b/i, "job");
	}
	return trimmed;
}

export function countPhrase(digest: Digest): string {
	const label = digest.sections.length === 1 ? digest.sections[0].label : "jobs";
	return `${digest.total} new ${countLabel(digest.total, label)}`;
}

/** Scraped text goes into a mail header here, so control characters must go. */
function headerText(text: string | null | undefined): string {
	return (text ?? "").replace(/\s+/g, " ").replace(/\p{Cc}/gu, "").trim();
}

/** The first listed job whose employer and title fit in the subject. */
function leadFor(digest: Digest): { org: string; subject: string } | null {
	const more = digest.total > 1 ? ` + ${digest.total - 1} more` : "";
	for (const job of digest.sections.flatMap(section => section.jobs)) {
		const org = headerText(job.org);
		const title = headerText(meaningfulTitle(job.job_title));
		const subject = `${org} is hiring: ${title}${more}`;
		if (org && title && subject.length <= SUBJECT_LIMIT) return { org, subject };
	}
	return null;
}

export function subjectFor(digest: Digest): string {
	if (digest.total <= 0 || !digest.sections.length) return "";
	return leadFor(digest)?.subject ?? shorten(countPhrase(digest), SUBJECT_LIMIT);
}

/** Inbox preview text. Names employers the subject does not. */
export function preheaderFor(digest: Digest): string {
	if (digest.total <= 0 || !digest.sections.length) return "";
	const lead = leadFor(digest);
	const orgs = new Map<string, string>();
	// One job from each section at a time, so every alert is represented.
	const rounds = Math.max(...digest.sections.map(section => section.jobs.length));
	for (let round = 0; round < rounds; round++) {
		for (const section of digest.sections) {
			const org = headerText(section.jobs[round]?.org);
			const key = normalizeOrgName(org);
			if (key && !orgs.has(key)) orgs.set(key, org);
		}
	}
	if (lead) orgs.delete(normalizeOrgName(lead.org));

	const [first, second, third] = orgs.values();
	if (!first) return `${countPhrase(digest)}.`;
	const names = third ? `${first}, ${second} and more` : second ? `${first} and ${second}` : first;
	return `${lead ? "Also new:" : "From"} ${names}.`;
}
