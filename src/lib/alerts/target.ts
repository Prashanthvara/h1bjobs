import type { AlertKind, AlertTarget, SubscriberAlert } from "@/lib/alerts/types";
import { jobMatchesPage, PREFIXES, type LandingJob, type LandingPage } from "@/lib/landingPages";

export function labelFor(kind: AlertKind, name: string): string {
	switch (kind) {
		case "field": return `${name.toLowerCase()} jobs`;
		case "state": return `jobs in ${name}`;
		case "employer": return `jobs at ${name}`;
		case "all": return "jobs";
	}
}

export function resolveTarget(kind: AlertKind, value: string, pages: LandingPage[]): AlertTarget | null {
	if (kind === "all") return value === "" ? { kind, value, label: labelFor(kind, "") } : null;

	const path = PREFIXES[kind] + value;
	const page = pages.find((p) => p.kind === kind && p.path === path);
	return page ? { kind, value, label: labelFor(kind, page.name) } : null;
}

export function matchesAlert({ kind, value }: Pick<SubscriberAlert, "kind" | "value">, job: LandingJob): boolean {
	return kind === "all" || jobMatchesPage(kind, PREFIXES[kind] + value, job);
}

export function pageUrl(siteUrl: string, kind: AlertKind, value: string): string {
	const root = siteUrl.replace(/\/$/, "") + "/";
	return kind === "all" ? root : `${root}jobs/${PREFIXES[kind]}${value}`;
}
