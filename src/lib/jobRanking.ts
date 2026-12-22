import type { Job, JobFilterState } from "@/lib/jobTypes";
import { splitList } from "@/lib/facets";
import { normalizeOrgName } from "@/lib/orgName";

export interface RankingWeights {
	orgPenalty: number;
	deptPenalty: number;
	affinityBoost: number;
}

/** Days of apparent age: an employer's second job ranks as if 1.2 days older, so newer batches still win. */
export const DEFAULT_RANKING_WEIGHTS: RankingWeights = {
	orgPenalty: 1.2,
	deptPenalty: 0.6,
	affinityBoost: 3,
};

export interface RankableJob {
	job_id: string;
	org: string | null;
	department: string[] | string | null;
	job_posting_date?: string | null;
}

export interface RankJobsOptions<T extends RankableJob = Job> {
	orgPenalty?: number;
	deptPenalty?: number;
	affinityBoost?: number;
	/** 0..1: how well a job matches the visitor's stored profile. */
	affinity?: ((job: T) => number) | null;
	/** Stop after placing this many top jobs; matches the prefix of the full ranking. */
	limit?: number;
}

export function departmentRankKey(job: Pick<RankableJob, "department">): string {
	return splitList(job.department)[0] ?? "";
}

const MS_PER_DAY = 86_400_000;

const MISSING_DATE_AGE = 1e6;

/** NUL, so free-text names containing the separator can't merge two groups. */
const GROUP_KEY_SEPARATOR = "\u0000";

interface PlacementCounter {
	placed: number;
}

interface RankItem<T extends RankableJob> {
	job: T;
	/** Age in days, minus any affinity boost. */
	base: number;
	/** Lower wins. */
	tie: number;
}

interface RankGroup<T extends RankableJob> {
	org: PlacementCounter;
	dept: PlacementCounter;
	items: RankItem<T>[];
	head: number;
}

/**
 * Not parseJobDate, which uses local midnight: the server (UTC) and the browser must compute the
 * same ages, or the list would reshuffle when the page loads.
 */
function postingTimestamp(value: RankableJob["job_posting_date"]): number | null {
	if (!value) return null;
	const parsed = Date.parse(value);
	return Number.isNaN(parsed) ? null : parsed;
}

/** Breaks ties by job_id, so the result doesn't depend on input order. */
function buildTiebreakRanks(jobs: RankableJob[]): number[] {
	const order = jobs.map((_, index) => index);
	order.sort((a, b) => {
		const idA = jobs[a].job_id ?? "";
		const idB = jobs[b].job_id ?? "";
		if (idA === idB) return 0;
		return idA < idB ? 1 : -1;
	});

	const ranks = new Array<number>(jobs.length);
	for (let rank = 0; rank < order.length; rank += 1) {
		ranks[order[rank]] = rank;
	}
	return ranks;
}

function counterFor(counters: Map<string, PlacementCounter>, key: string): PlacementCounter {
	let counter = counters.get(key);
	if (!counter) {
		counter = { placed: 0 };
		counters.set(key, counter);
	}
	return counter;
}

/**
 * Spreads the top of the list across employers and departments. Repeatedly places the job with the lowest
 * `age + orgPenalty * (employer's jobs placed) + deptPenalty * (department's jobs placed) - affinity boost`.
 *
 * Within one (employer, department) group the penalties are equal, so only each group's first remaining
 * job needs checking. That keeps 1000 jobs around 2ms, fast enough to rerun on every filter change.
 */
export function rankJobs<T extends RankableJob>(jobs: T[], options: RankJobsOptions<T> = {}): T[] {
	const count = jobs.length;
	const {
		orgPenalty = DEFAULT_RANKING_WEIGHTS.orgPenalty,
		deptPenalty = DEFAULT_RANKING_WEIGHTS.deptPenalty,
		affinityBoost = DEFAULT_RANKING_WEIGHTS.affinityBoost,
		affinity = null,
		limit,
	} = options;
	const target =
		limit === undefined
			? count
			: Number.isNaN(limit)
				? 0
				: Math.max(0, Math.min(count, Math.floor(limit)));
	if (count === 0 || target === 0) return [];
	if (count === 1) return [jobs[0]];

	const tiebreak = buildTiebreakRanks(jobs);

	// Relative to the newest job rather than today, so a filtered list of old jobs still ranks sensibly.
	let newest = 0;
	for (const job of jobs) {
		const timestamp = postingTimestamp(job.job_posting_date);
		if (timestamp !== null && timestamp > newest) newest = timestamp;
	}

	const orgCounters = new Map<string, PlacementCounter>();
	const deptCounters = new Map<string, PlacementCounter>();
	const groups = new Map<string, RankGroup<T>>();

	for (let index = 0; index < count; index += 1) {
		const job = jobs[index];
		const orgKey = normalizeOrgName(job.org);
		const deptKey = departmentRankKey(job);
		const groupKey = `${orgKey}${GROUP_KEY_SEPARATOR}${deptKey}`;

		let group = groups.get(groupKey);
		if (!group) {
			group = {
				org: counterFor(orgCounters, orgKey),
				dept: counterFor(deptCounters, deptKey),
				items: [],
				head: 0,
			};
			groups.set(groupKey, group);
		}

		const timestamp = postingTimestamp(job.job_posting_date);
		const age = timestamp === null ? MISSING_DATE_AGE : (newest - timestamp) / MS_PER_DAY;
		const boost = affinity ? affinityBoost * affinity(job) : 0;

		group.items.push({ job, base: age - boost, tie: tiebreak[index] });
	}

	for (const group of groups.values()) {
		group.items.sort((a, b) => a.base - b.base || a.tie - b.tie);
	}

	const groupList = [...groups.values()];
	const ranked = new Array<T>(target);

	for (let placed = 0; placed < target; placed += 1) {
		let best: RankGroup<T> | null = null;
		let bestScore = Infinity;
		let bestTie = Infinity;

		for (let index = 0; index < groupList.length; index += 1) {
			const group = groupList[index];
			if (group.head >= group.items.length) continue;

			const item = group.items[group.head];
			const score = item.base + orgPenalty * group.org.placed + deptPenalty * group.dept.placed;

			if (score < bestScore || (score === bestScore && item.tie < bestTie)) {
				bestScore = score;
				bestTie = item.tie;
				best = group;
			}
		}

		if (!best) break;

		ranked[placed] = best.items[best.head].job;
		best.head += 1;
		best.org.placed += 1;
		best.dept.placed += 1;
	}

	return ranked;
}

export function hasActiveJobFilters(state: JobFilterState): boolean {
	return Boolean(
		state.org ||
		state.keyword ||
		state.department ||
		state.dateRange ||
		state.locations.length > 0 ||
		state.search
	);
}

/**
 * Filtering to one employer or department makes spreading across it pointless, so its penalty is dropped
 * and those results stay in date order.
 */
export function resolveRankingOptions(state: JobFilterState): RankJobsOptions {
	return {
		orgPenalty: state.org ? 0 : DEFAULT_RANKING_WEIGHTS.orgPenalty,
		deptPenalty: state.department ? 0 : DEFAULT_RANKING_WEIGHTS.deptPenalty,
	};
}
