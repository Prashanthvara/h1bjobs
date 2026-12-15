import { describe, expect, it } from "vitest";
import { AFFINITY_MAX_ENTRIES, AFFINITY_STORAGE_KEY, buildAffinityFn, readAffinityProfile, recordAffinitySignal } from "./jobAffinity";
import type { Job } from "./jobTypes";

const DAY = 86_400_000;
const NOW = Date.parse("2026-08-17T12:00:00Z");

function fakeStorage(stored?: string): Storage {
	const map = new Map(stored === undefined ? [] : [[AFFINITY_STORAGE_KEY, stored]]);
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
	} as Storage;
}

const blockedStorage = {
	getItem: () => { throw new Error("denied"); },
	setItem: () => { throw new Error("denied"); },
} as unknown as Storage;

describe("stored preferences", () => {
	it("accumulates per facet, normalizes employers, and ignores blanks", () => {
		const storage = fakeStorage();
		recordAffinitySignal("departments", "Research", storage, NOW);
		recordAffinitySignal("departments", "Research", storage, NOW);
		recordAffinitySignal("departments", "  ", storage, NOW);
		recordAffinitySignal("orgs", "The Ohio State University", storage, NOW);
		expect(readAffinityProfile(storage, NOW)).toMatchObject({
			departments: { Research: 2 },
			orgs: { "ohio state university": 1 },
		});
	});

	it("halves every two weeks and eventually disappears", () => {
		const storage = fakeStorage();
		recordAffinitySignal("keywords", "Python", storage, NOW);
		expect(readAffinityProfile(storage, NOW + 14 * DAY)?.keywords.Python).toBeCloseTo(0.5, 5);
		expect(readAffinityProfile(storage, NOW + 365 * DAY)).toBeNull();
	});

	it("keeps only the strongest entries", () => {
		const storage = fakeStorage();
		recordAffinitySignal("keywords", "winner", storage, NOW);
		recordAffinitySignal("keywords", "winner", storage, NOW);
		for (let i = 0; i < AFFINITY_MAX_ENTRIES + 10; i++) recordAffinitySignal("keywords", `k${i}`, storage, NOW);
		const keywords = readAffinityProfile(storage, NOW)!.keywords;
		expect(Object.keys(keywords)).toHaveLength(AFFINITY_MAX_ENTRIES);
		expect(keywords.winner).toBe(2);
	});

	it.each(["{not json", "null", '{"v":99,"orgs":{"yale":1}}', '{"v":1,"updated":0,"orgs":{"yale":"lots"},"departments":null}'])(
		"ignores unusable data: %s",
		(stored) => expect(readAffinityProfile(fakeStorage(stored), NOW)).toBeNull()
	);

	it("survives blocked or missing storage", () => {
		for (const storage of [blockedStorage, null]) {
			expect(() => recordAffinitySignal("orgs", "Yale", storage, NOW)).not.toThrow();
			expect(readAffinityProfile(storage, NOW)).toBeNull();
		}
	});
});

it("scores a job from 0 to 1 by how well it matches each facet", () => {
	const score = buildAffinityFn({
		v: 1,
		updated: NOW,
		orgs: { "yale university": 4 },
		departments: { Research: 4, Facilities: 1 },
		locations: { "New Haven, CT": 4 },
		keywords: { Python: 4 },
	});
	const job = (org: string, department: string, keywords: string[], location: string[]) =>
		({ org, department, keywords, location }) as Job;

	expect(score(job("The Yale University", "Research", ["Python"], ["New Haven, CT"]))).toBeCloseTo(1, 5);
	expect(score(job("Duke", "Research", [], []))).toBeCloseTo(0.25, 5);
	expect(score(job("Duke", "Facilities", [], []))).toBeCloseTo(0.0625, 5);
	expect(score(job("Duke", "Legal", [], []))).toBe(0);
});
