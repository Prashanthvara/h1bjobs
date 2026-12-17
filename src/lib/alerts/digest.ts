import { matchesAlert, pageUrl } from "@/lib/alerts/target";
import type { Digest, DigestJob, DigestSection, SubscriberAlert } from "@/lib/alerts/types";

// Date.parse handles timezone offsets but drops the last three digits of a Postgres timestamp.
function microseconds(iso: string): number {
	const extra = iso.match(/\.\d{3}(\d{1,3})/)?.[1] ?? "";
	return Date.parse(iso) * 1000 + Number(extra.padEnd(3, "0"));
}

export function buildDigest(alerts: SubscriberAlert[], jobs: DigestJob[], siteUrl: string): Digest {
	const candidates = jobs.map((job) => ({ job, seen: microseconds(job.first_seen_at) }));
	const claimed = new Set<string>();
	const groups: { section: DigestSection; matches: typeof candidates }[] = [];
	let total = 0;

	for (const alert of alerts) {
		const cutoff = microseconds(alert.last_cutoff_at);
		const matches: typeof candidates = [];
		for (const candidate of candidates) {
			const { job, seen } = candidate;
			if (seen > cutoff && !claimed.has(job.job_id) && matchesAlert(alert, job)) {
				claimed.add(job.job_id);
				matches.push(candidate);
			}
		}
		if (!matches.length) continue;

		matches.sort((a, b) => b.seen - a.seen || b.job.job_id.localeCompare(a.job.job_id));
		total += matches.length;
		const section: DigestSection = {
			label: alert.label,
			pageUrl: pageUrl(siteUrl, alert.kind, alert.value),
			total: matches.length,
			jobs: [],
		};
		groups.push({ section, matches });
	}

	const limit = Math.min(total, alerts.length >= 2 ? 10 : 8);
	let shown = 0;
	for (let round = 0; shown < limit; round++) {
		for (const { section, matches } of groups) {
			const candidate = matches[round];
			if (!candidate) continue;
			section.jobs.push(candidate.job);
			shown++;
			if (shown === limit) break;
		}
	}
	return { sections: groups.map(({ section }) => section), total, shown };
}

function shorten(text: string, limit: number): string {
	if (text.length <= limit) return text;
	const start = text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
	return start + "…";
}

export function subjectFor(digest: Digest): string {
	const lead = digest.sections[0]?.jobs[0];
	if (!lead) return "";

	const title = lead.job_title?.replace(/\s+/g, " ").trim() || "Job";
	const org = lead.org?.replace(/\s+/g, " ").trim();
	const more = digest.total > 1 ? ` + ${digest.total - 1} more` : "";
	// Leave room for at least the title ellipsis even with an unusually long employer name.
	const employer = org ? ` at ${shorten(org, 70 - "… at ".length - more.length)}` : "";
	const suffix = employer + more;
	return shorten(title, 70 - suffix.length) + suffix;
}
