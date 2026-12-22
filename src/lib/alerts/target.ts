import type { AlertKind, AlertTarget, SubscriberAlert } from "@/lib/alerts/types";
import { jobMatchesPage, PREFIXES, stateCodeForSlug, type LandingJob, type LandingPage } from "@/lib/landingPages";

export function parseFieldStateValue(value: string): { fieldSlug: string; stateSlug: string } | null {
	const parts = value.split("/");
	if (parts.length !== 2) return null;
	const [fieldSlug, stateSlug] = parts;
	if (!fieldSlug || !stateSlug) return null;
	return { fieldSlug, stateSlug };
}

export function fieldStateLabel(fieldName: string, stateName: string): string {
	return `${fieldName.toLowerCase()} jobs in ${stateName}`;
}

export function labelFor(kind: AlertKind, name: string): string {
	switch (kind) {
		case "field": return `${name.toLowerCase()} jobs`;
		case "state": return `jobs in ${name}`;
		case "employer": return `jobs at ${name}`;
		case "field_state": {
			const parsed = parseFieldStateValue(name);
			return parsed ? fieldStateLabel(parsed.fieldSlug, parsed.stateSlug) : `${name.toLowerCase()} jobs`;
		}
		case "all": return "jobs";
	}
}

export function resolveTarget(kind: AlertKind, value: string, pages: LandingPage[]): AlertTarget | null {
	if (kind === "all") return value === "" ? { kind, value, label: labelFor(kind, "") } : null;

	if (kind === "field_state") {
		const parsed = parseFieldStateValue(value);
		if (!parsed) return null;
		const fieldPage = pages.find((p) => p.kind === "field" && p.path === PREFIXES.field + parsed.fieldSlug);
		const statePage = pages.find((p) => p.kind === "state" && p.path === PREFIXES.state + parsed.stateSlug);
		if (!fieldPage || !statePage) return null;
		const fieldSlug = fieldPage.path.slice(PREFIXES.field.length);
		const stateSlug = statePage.path.slice(PREFIXES.state.length);
		return {
			kind: "field_state",
			value: `${fieldSlug}/${stateSlug}`,
			label: fieldStateLabel(fieldPage.name, statePage.name),
		};
	}

	const path = PREFIXES[kind] + value;
	const page = pages.find((p) => p.kind === kind && p.path === path);
	return page ? { kind, value, label: labelFor(kind, page.name) } : null;
}

export function matchesAlert({ kind, value }: Pick<SubscriberAlert, "kind" | "value">, job: LandingJob): boolean {
	if (kind === "all") return true;
	if (kind === "field_state") {
		const parsed = parseFieldStateValue(value);
		if (!parsed) return false;
		return (
			jobMatchesPage("field", PREFIXES.field + parsed.fieldSlug, job) &&
			jobMatchesPage("state", PREFIXES.state + parsed.stateSlug, job)
		);
	}
	return jobMatchesPage(kind, PREFIXES[kind] + value, job);
}

export function pageUrl(siteUrl: string, kind: AlertKind, value: string): string {
	const root = siteUrl.replace(/\/$/, "") + "/";
	if (kind === "all") return root;
	if (kind === "field_state") {
		const parsed = parseFieldStateValue(value);
		if (!parsed) throw new Error("Invalid combined alert");
		const code = stateCodeForSlug(parsed.stateSlug);
		const base = `${root}jobs/${PREFIXES.field}${parsed.fieldSlug}`;
		if (!code) throw new Error("Unknown alert state");
		return `${base}?state=${code}`;
	}
	return `${root}jobs/${PREFIXES[kind]}${value}`;
}
