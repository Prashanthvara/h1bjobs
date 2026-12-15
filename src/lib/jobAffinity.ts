import type { Job } from "@/lib/jobTypes";
import { normalizeOrgName } from "@/lib/orgName";
import { splitList } from "@/lib/facets";
import { normalizeJobLocations } from "@/lib/jobFilterUtils";

/** localStorage, not a cookie: reading a cookie would stop the home page from being cached. Bump v1 if the shape changes. */
export const AFFINITY_STORAGE_KEY = "h1b:affinity:v1";

export const AFFINITY_HALF_LIFE_DAYS = 14;

export const AFFINITY_MAX_ENTRIES = 20;

const AFFINITY_MIN_WEIGHT = 0.05;

const MS_PER_DAY = 86_400_000;

export type AffinityFacet = "orgs" | "departments" | "locations" | "keywords";

const FACETS: readonly AffinityFacet[] = ["orgs", "departments", "locations", "keywords"];

export interface AffinityProfile {
	v: 1;
	/** When the weights were last written, in epoch ms. */
	updated: number;
	orgs: Record<string, number>;
	departments: Record<string, number>;
	locations: Record<string, number>;
	keywords: Record<string, number>;
}

/** Employers use the normalized name, so a saved preference matches every spelling. */
function storageKeyFor(facet: AffinityFacet, value: string): string {
	const trimmed = value.trim();
	if (!trimmed) return "";
	return facet === "orgs" ? normalizeOrgName(trimmed) : trimmed;
}

function emptyProfile(now: number): AffinityProfile {
	return { v: 1, updated: now, orgs: {}, departments: {}, locations: {}, keywords: {} };
}

function readWeights(source: unknown): Record<string, number> {
	if (!source || typeof source !== "object") return {};
	const weights: Record<string, number> = {};
	for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
		if (typeof value === "number" && Number.isFinite(value) && value > 0) {
			weights[key] = value;
		}
	}
	return weights;
}

function isEmpty(profile: AffinityProfile): boolean {
	return FACETS.every((facet) => Object.keys(profile[facet]).length === 0);
}

function decayProfile(profile: AffinityProfile, now: number): AffinityProfile {
	const elapsedDays = Math.max(now - profile.updated, 0) / MS_PER_DAY;
	const factor = Math.pow(0.5, elapsedDays / AFFINITY_HALF_LIFE_DAYS);

	const decayed = emptyProfile(now);
	for (const facet of FACETS) {
		const entries = Object.entries(profile[facet])
			.map(([key, weight]) => [key, weight * factor] as const)
			.filter(([, weight]) => weight >= AFFINITY_MIN_WEIGHT)
			.sort((a, b) => b[1] - a[1])
			.slice(0, AFFINITY_MAX_ENTRIES);
		decayed[facet] = Object.fromEntries(entries);
	}
	return decayed;
}

function defaultStorage(): Storage | null {
	try {
		return typeof window === "undefined" ? null : window.localStorage;
	} catch {
		return null;
	}
}

/** Null when there is nothing usable. Storage access can throw, e.g. in Safari private mode. */
export function readAffinityProfile(
	storage: Storage | null = defaultStorage(),
	now: number = Date.now()
): AffinityProfile | null {
	if (!storage) return null;

	let raw: string | null;
	try {
		raw = storage.getItem(AFFINITY_STORAGE_KEY);
	} catch {
		return null;
	}
	if (!raw) return null;

	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}

	if (!parsed || typeof parsed !== "object") return null;
	const candidate = parsed as Partial<AffinityProfile>;
	if (candidate.v !== 1) return null;

	const stored = emptyProfile(
		typeof candidate.updated === "number" && Number.isFinite(candidate.updated)
			? candidate.updated
			: now
	);
	for (const facet of FACETS) {
		stored[facet] = readWeights(candidate[facet]);
	}

	const decayed = decayProfile(stored, now);
	return isEmpty(decayed) ? null : decayed;
}

/** Pass only explicit filter choices: search text may be personal. */
export function recordAffinitySignal(
	facet: AffinityFacet,
	value: string,
	storage: Storage | null = defaultStorage(),
	now: number = Date.now()
): void {
	if (!storage) return;

	const key = storageKeyFor(facet, value);
	if (!key) return;

	const current = readAffinityProfile(storage, now) ?? emptyProfile(now);
	const updated: AffinityProfile = { ...current, updated: now };
	updated[facet] = { ...current[facet], [key]: (current[facet][key] ?? 0) + 1 };

	const capped = decayProfile(updated, now);

	try {
		storage.setItem(AFFINITY_STORAGE_KEY, JSON.stringify(capped));
	} catch {
		// Storage is full or disabled. Losing a preference is fine.
	}
}

function facetValuesOf(job: Job, facet: AffinityFacet): string[] {
	switch (facet) {
		case "orgs": {
			const key = normalizeOrgName(job.org);
			return key ? [key] : [];
		}
		case "departments":
			return splitList(job.department);
		case "locations":
			return normalizeJobLocations(job.location);
		case "keywords":
			return splitList(job.keywords);
	}
}

/** Averages the four facets, each scaled by its own strongest weight, so the score stays within 0..1. */
export function buildAffinityFn(profile: AffinityProfile): (job: Job) => number {
	const maxima = new Map<AffinityFacet, number>();
	for (const facet of FACETS) {
		const weights = Object.values(profile[facet]);
		maxima.set(facet, weights.length > 0 ? Math.max(...weights) : 0);
	}

	return (job: Job): number => {
		let total = 0;
		for (const facet of FACETS) {
			const max = maxima.get(facet) ?? 0;
			if (max <= 0) continue;

			let best = 0;
			for (const value of facetValuesOf(job, facet)) {
				const weight = profile[facet][value] ?? 0;
				if (weight > best) best = weight;
			}
			total += best / max;
		}
		return total / FACETS.length;
	};
}
