// Reproducible offline synthetic fixtures for email alerts preview and load simulation.
// Uses only invented .example / .invalid addresses and synthetic jobs — never production data.

export const DEFAULT_CUTOFF = "2026-12-21T11:00:00Z";
export const DEFAULT_LOOKBACK_DAYS = 4;
export const DEFAULT_SITE_URL = "https://h1bcapexemptjobs.com";

export function isoMinusMs(iso, ms) {
	return new Date(Date.parse(iso) - ms).toISOString();
}

export function isoMinusDays(iso, days) {
	return isoMinusMs(iso, days * 86_400_000);
}

export function dateOnlyMinusDays(iso, days) {
	return isoMinusDays(iso, days).slice(0, 10);
}

// Deterministic mulberry32 PRNG for reproducible shuffling and load-test generation.
export function createRng(seed = 42) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function deterministicShuffle(items, seed = 42) {
	const rng = createRng(seed);
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

const SYNTHETIC_RESEARCH_ORGS = [
	{ org: "University of Florida", loc: "Gainesville, FL" },
	{ org: "Johns Hopkins University", loc: "Baltimore, MD" },
	{ org: "Harvard University", loc: "Cambridge, MA" },
	{ org: "Stanford University", loc: "Stanford, CA" },
	{ org: "University of Michigan", loc: "Ann Arbor, MI" },
	{ org: "Massachusetts Institute of Technology", loc: "Cambridge, MA" },
	{ org: "University of Washington", loc: "Seattle, WA" },
	{ org: "Mayo Clinic", loc: "Rochester, MN" },
	{ org: "Cleveland Clinic", loc: "Cleveland, OH" },
	{ org: "Duke University", loc: "Durham, NC" },
	{ org: "Cornell University", loc: "Ithaca, NY" },
	{ org: "University of Texas MD Anderson", loc: "Houston, TX" },
	{ org: "Emory University", loc: "Atlanta, GA" },
	{ org: "Northwestern University", loc: "Evanston, IL" },
	{ org: "University of Pennsylvania", loc: "Philadelphia, PA" },
	{ org: "Vanderbilt University", loc: "Nashville, TN" },
];

const SYNTHETIC_OTHER_ORGS = [
	{ org: "University of Florida", loc: "Gainesville, FL" },
	{ org: "Ohio State University", loc: "Columbus, OH" },
	{ org: "University of Wisconsin", loc: "Madison, WI" },
];

const SYNTHETIC_TITLES = [
	"Postdoctoral Research Associate",
	"Research Data Scientist",
	"Clinical Research Coordinator",
	"Biostatistician",
	"Computational Biology Fellow",
	"Machine Learning Engineer",
	"Research Systems Analyst",
	"Laboratory Operations Specialist",
	"Staff Software Engineer",
	"Financial Planning Analyst",
];

const SYNTHETIC_DEPARTMENTS = ["Research", "Healthcare", "Engineering", "Finance", "Education"];

function makeJob(id, cutoffIso, offsetMinutes, overrides = {}) {
	const firstSeen = isoMinusMs(cutoffIso, offsetMinutes * 60_000);
	return {
		job_id: id,
		org: "Johns Hopkins University",
		job_title: "Research Data Analyst",
		location: ["Baltimore, MD"],
		department: "Research",
		url: `https://jobs.example.invalid/apply/${encodeURIComponent(id)}`,
		job_posting_date: firstSeen.slice(0, 10),
		first_seen_at: firstSeen,
		...overrides,
	};
}

/**
 * Modeled on the December 21 launch-plan replay:
 * 330 eligible jobs across 18 employers, 88 research jobs across 16 employers,
 * 9 Florida research jobs from 1 employer (University of Florida), and heavy UF batch.
 */
function buildDefaultReplay(cutoffIso, lookbackDays) {
	const priorCutoff = isoMinusDays(cutoffIso, lookbackDays);
	const jobs = [];
	let seq = 1;
	const nextId = (prefix) => `${prefix}-${String(seq++).padStart(4, "0")}`;

	// 9 Florida research jobs from 1 employer (UF), placed among the newest timestamps
	// so the current newest-first ranker surfaces UF heavily.
	for (let i = 0; i < 9; i++) {
		jobs.push(
			makeJob(nextId("uf-res"), cutoffIso, 5 + i * 3, {
				org: "University of Florida",
				job_title: `Florida Research Fellow ${i + 1}`,
				location: ["Gainesville, FL"],
				department: "Research",
				job_posting_date: dateOnlyMinusDays(cutoffIso, i % 3),
			}),
		);
	}

	// Remaining 79 research jobs across the other 15 research employers (total research = 88, 16 employers).
	for (let i = 0; i < 79; i++) {
		const employer = SYNTHETIC_RESEARCH_ORGS[1 + (i % (SYNTHETIC_RESEARCH_ORGS.length - 1))];
		jobs.push(
			makeJob(nextId("res"), cutoffIso, 40 + i * 18, {
				org: employer.org,
				job_title: `${SYNTHETIC_TITLES[i % 5]} ${i + 1}`,
				location: [employer.loc],
				department: "Research",
				job_posting_date: dateOnlyMinusDays(cutoffIso, (i % 4)),
			}),
		);
	}

	// 242 non-research jobs (total = 330 across 18 employers).
	// Include a heavy burst of UF non-research jobs at recent timestamps to expose single-employer clustering.
	for (let i = 0; i < 90; i++) {
		const dept = SYNTHETIC_DEPARTMENTS[1 + (i % (SYNTHETIC_DEPARTMENTS.length - 1))];
		jobs.push(
			makeJob(nextId("uf-gen"), cutoffIso, i < 12 ? 2 + i * 2 : 120 + i * 12, {
				org: "University of Florida",
				job_title: `${dept} Specialist ${i + 1}`,
				location: ["Gainesville, FL"],
				department: dept,
				job_posting_date: dateOnlyMinusDays(cutoffIso, i % 4),
			}),
		);
	}
	for (let i = 0; i < 152; i++) {
		const employer = SYNTHETIC_OTHER_ORGS[1 + (i % 2)];
		const dept = SYNTHETIC_DEPARTMENTS[1 + (i % (SYNTHETIC_DEPARTMENTS.length - 1))];
		jobs.push(
			makeJob(nextId("gen"), cutoffIso, 200 + i * 15, {
				org: employer.org,
				job_title: `${SYNTHETIC_TITLES[5 + (i % 5)]} ${i + 1}`,
				location: [employer.loc],
				department: dept,
				job_posting_date: dateOnlyMinusDays(cutoffIso, i % 5),
			}),
		);
	}

	return {
		name: "default-replay",
		description: "330 jobs across 18 employers (88 research / 16 employers, 9 Florida research / 1 employer) with recent UF burst.",
		recipient: "researcher-replay@example.invalid",
		alerts: [
			{ kind: "all", value: "", label: "jobs", last_cutoff_at: priorCutoff },
		],
		jobs,
		expectedNotes: [
			"Baseline newest-first ranking clusters University of Florida jobs in the first 8 picks.",
		],
	};
}

function buildSingleEmployerBatch(cutoffIso, lookbackDays) {
	const priorCutoff = isoMinusDays(cutoffIso, lookbackDays);
	const jobs = Array.from({ length: 60 }, (_, i) =>
		makeJob(`single-${String(i + 1).padStart(3, "0")}`, cutoffIso, 10 + i * 15, {
			org: "University of Florida",
			job_title: `University Research Scientist ${i + 1}`,
			location: ["Gainesville, FL"],
			department: i % 2 === 0 ? "Research" : "Healthcare",
			job_posting_date: dateOnlyMinusDays(cutoffIso, i % 4),
		}),
	);

	return {
		name: "single-employer-batch",
		description: "Large single-employer batch (60 jobs from one employer) confirming all 8 slots fill when only one employer matches.",
		recipient: "single-batch@example.invalid",
		alerts: [
			{ kind: "employer", value: "university-of-florida", label: "jobs at University of Florida", last_cutoff_at: priorCutoff },
		],
		jobs,
		expectedNotes: [
			"Single-employer alert should still fill all 8 featured slots from that employer.",
		],
	};
}

function buildSparseResults(cutoffIso, lookbackDays) {
	const priorCutoff = isoMinusDays(cutoffIso, lookbackDays);
	const jobs = [
		makeJob("sparse-001", cutoffIso, 90, {
			org: "Mayo Clinic",
			job_title: "Genomics Research Associate",
			location: ["Rochester, MN"],
			department: "Research",
			job_posting_date: dateOnlyMinusDays(cutoffIso, 1),
		}),
		makeJob("sparse-002", cutoffIso, 180, {
			org: "Cleveland Clinic",
			job_title: "Translational Research Fellow",
			location: ["Cleveland, OH"],
			department: "Research",
			job_posting_date: dateOnlyMinusDays(cutoffIso, 2),
		}),
		// Older than cutoff — must be excluded.
		makeJob("sparse-old", cutoffIso, lookbackDays * 1440 + 60, {
			org: "Mayo Clinic",
			job_title: "Old Posting Before Cutoff",
			location: ["Rochester, MN"],
			department: "Research",
			job_posting_date: dateOnlyMinusDays(cutoffIso, lookbackDays + 1),
		}),
	];

	return {
		name: "sparse-results",
		description: "Sparse window (2 eligible research matches, 1 pre-cutoff job, 1 empty state alert skipped).",
		recipient: "sparse@example.invalid",
		alerts: [
			{ kind: "field", value: "research", label: "research jobs", last_cutoff_at: priorCutoff },
			{ kind: "state", value: "wyoming", label: "jobs in Wyoming", last_cutoff_at: priorCutoff },
		],
		jobs,
		expectedNotes: [
			"Wyoming alert has 0 matches and should be skipped; research section shows 2 matches.",
			"sparse-old is older than the cutoff and must be excluded.",
		],
	};
}

function buildEmptyWindow(cutoffIso, lookbackDays) {
	const priorCutoff = isoMinusDays(cutoffIso, lookbackDays);
	const jobs = [
		makeJob("empty-pre-cutoff", cutoffIso, lookbackDays * 1440, {
			org: "Stanford University",
			job_title: "Exact Cutoff Boundary Job",
			location: ["Stanford, CA"],
			department: "Research",
			job_posting_date: dateOnlyMinusDays(cutoffIso, lookbackDays),
		}),
	];

	return {
		name: "empty-window",
		description: "No eligible jobs strictly after the cutoff (exact boundary timestamp stays excluded -> email skipped).",
		recipient: "quiet@example.invalid",
		alerts: [
			{ kind: "all", value: "", label: "jobs", last_cutoff_at: priorCutoff },
		],
		jobs,
		expectedNotes: [
			"Digest total must be 0 and send must be skipped (quiet search).",
		],
	};
}

function buildOverlappingFilters(cutoffIso, lookbackDays) {
	const priorCutoff = isoMinusDays(cutoffIso, lookbackDays);
	const jobs = [
		...Array.from({ length: 12 }, (_, i) =>
			makeJob(`ov-res-${String(i + 1).padStart(2, "0")}`, cutoffIso, 15 + i * 20, {
				org: SYNTHETIC_RESEARCH_ORGS[i % SYNTHETIC_RESEARCH_ORGS.length].org,
				job_title: `Research Engineer ${i + 1}`,
				location: [SYNTHETIC_RESEARCH_ORGS[i % SYNTHETIC_RESEARCH_ORGS.length].loc],
				department: "Research",
				job_posting_date: dateOnlyMinusDays(cutoffIso, i % 3),
			}),
		),
		...Array.from({ length: 4 }, (_, i) =>
			makeJob(`ov-fin-${String(i + 1).padStart(2, "0")}`, cutoffIso, 25 + i * 25, {
				org: "Johns Hopkins University",
				job_title: `Finance Analyst ${i + 1}`,
				location: ["Baltimore, MD"],
				department: "Finance",
				job_posting_date: dateOnlyMinusDays(cutoffIso, i % 2),
			}),
		),
	];

	return {
		name: "overlapping-filters",
		description: "All-jobs saved first and research saved second (tests overlap prioritization vs baseline starvation).",
		recipient: "overlap@example.invalid",
		alerts: [
			{ kind: "all", value: "", label: "jobs", last_cutoff_at: priorCutoff },
			{ kind: "field", value: "research", label: "research jobs", last_cutoff_at: priorCutoff },
		],
		jobs,
		expectedNotes: [
			"Baseline buildDigest claims 'all' first so 'research jobs' gets no section.",
			"Updated buildDigest (section 4) assigns overlaps to 'research jobs' first and labels the remainder 'Other new jobs'.",
		],
	};
}

function buildFieldStateOverlap(cutoffIso, lookbackDays) {
	const priorCutoff = isoMinusDays(cutoffIso, lookbackDays);
	const jobs = [
		...Array.from({ length: 5 }, (_, i) =>
			makeJob(`fs-fl-res-${i + 1}`, cutoffIso, 10 + i * 10, {
				org: "University of Florida",
				job_title: `Florida AI Research Fellow ${i + 1}`,
				location: ["Gainesville, FL"],
				department: "Research",
				job_posting_date: dateOnlyMinusDays(cutoffIso, i % 2),
			}),
		),
		...Array.from({ length: 4 }, (_, i) =>
			makeJob(`fs-md-res-${i + 1}`, cutoffIso, 30 + i * 10, {
				org: "Johns Hopkins University",
				job_title: `Maryland Research Scientist ${i + 1}`,
				location: ["Baltimore, MD"],
				department: "Research",
				job_posting_date: dateOnlyMinusDays(cutoffIso, i % 3),
			}),
		),
		makeJob("fs-fl-fin-1", cutoffIso, 20, {
			org: "University of Florida",
			job_title: "Florida Grant Accountant",
			location: ["Gainesville, FL"],
			department: "Finance",
			job_posting_date: dateOnlyMinusDays(cutoffIso, 1),
		}),
	];

	return {
		name: "field-state-overlap",
		description: "Combined field_state alert ('research/florida') paired with broader 'research' alert.",
		recipient: "florida-research@example.invalid",
		alerts: [
			{ kind: "field_state", value: "research/florida", label: "research jobs in Florida", last_cutoff_at: priorCutoff },
			{ kind: "field", value: "research", label: "research jobs", last_cutoff_at: priorCutoff },
		],
		jobs,
		expectedNotes: [
			"Uses field_state value 'research/florida'. Matching assigns 5 FL jobs to 'research jobs in Florida' and 4 MD jobs to 'research jobs' (0 finance jobs).",
		],
	};
}

function buildEdgeCases(cutoffIso, lookbackDays) {
	const priorCutoff = isoMinusMs(cutoffIso, lookbackDays * 86_400_000);
	const microCutoff = "2026-12-17T11:00:00.123456Z";
	const jobs = [
		makeJob("edge-xss", cutoffIso, 5, {
			org: "A & B <University> \"Labs\"",
			job_title: "Research <script>alert(1)</script> Fellow",
			location: ["<script>city</script>, MD"],
			department: "Research",
			url: "https://jobs.example.invalid/apply?a=1&b=2",
			job_posting_date: dateOnlyMinusDays(cutoffIso, 0),
		}),
		makeJob("edge-bad-url-js", cutoffIso, 10, {
			org: "Example Medical Center",
			job_title: "Unsafe JavaScript URL Role",
			location: ["Boston, MA"],
			department: "Research",
			url: "javascript:alert(1)",
			job_posting_date: dateOnlyMinusDays(cutoffIso, 1),
		}),
		makeJob("edge-bad-url-rel", cutoffIso, 15, {
			org: "Example Medical Center",
			job_title: "Relative URL Role",
			location: ["Boston, MA"],
			department: "Research",
			url: "/relative/job/path",
			job_posting_date: dateOnlyMinusDays(cutoffIso, 1),
		}),
		makeJob("edge-long", cutoffIso, 20, {
			org: "International Institute of Interdisciplinary Biomedical and Computational Research Excellence",
			job_title: "Senior Principal Postdoctoral Computational Genomics and Translational Informatics Research Fellow",
			location: ["Ann Arbor, MI", "Detroit, MI"],
			department: "Research",
			job_posting_date: null,
		}),
		makeJob("edge-micro-eq", microCutoff, 0, {
			org: "Duke University",
			job_title: "Exact Microsecond Boundary (Excluded)",
			location: ["Durham, NC"],
			department: "Research",
			first_seen_at: microCutoff,
			job_posting_date: "2026-12-17",
		}),
		makeJob("edge-micro-gt", microCutoff, 0, {
			org: "Duke University",
			job_title: "One Microsecond Newer (Included)",
			location: ["Durham, NC"],
			department: "Research",
			first_seen_at: "2026-12-17T11:00:00.123457Z",
			job_posting_date: "2026-12-17",
		}),
	];

	return {
		name: "edge-cases",
		description: "HTML escaping, unsafe/relative URLs, long titles/orgs, null job_posting_date, and microsecond cutoff boundary.",
		recipient: "edge@example.invalid",
		alerts: [
			{ kind: "field", value: "research", label: "research jobs", last_cutoff_at: microCutoff },
		],
		jobs,
		expectedNotes: [
			"HTML must escape scraped angle brackets and quotes; javascript: and relative URLs must not become href links.",
			"edge-micro-eq must be excluded and edge-micro-gt must be included.",
			`Reference standard prior cutoff: ${priorCutoff}.`,
		],
	};
}

export const FIXTURE_BUILDERS = {
	"default-replay": buildDefaultReplay,
	"single-employer-batch": buildSingleEmployerBatch,
	"sparse-results": buildSparseResults,
	"empty-window": buildEmptyWindow,
	"overlapping-filters": buildOverlappingFilters,
	"field-state-overlap": buildFieldStateOverlap,
	"edge-cases": buildEdgeCases,
};

export const FIXTURE_NAMES = Object.keys(FIXTURE_BUILDERS);

export function buildFixture(name, opts = {}) {
	const builder = FIXTURE_BUILDERS[name];
	if (!builder) {
		throw new Error(`Unknown fixture "${name}". Available fixtures: ${FIXTURE_NAMES.join(", ")}`);
	}
	const cutoffIso = opts.cutoffIso ?? DEFAULT_CUTOFF;
	const lookbackDays = opts.lookbackDays ?? DEFAULT_LOOKBACK_DAYS;
	const fixture = builder(cutoffIso, lookbackDays);
	const jobs = opts.shuffle ? deterministicShuffle(fixture.jobs, opts.seed ?? 42) : fixture.jobs;
	return { ...fixture, cutoffIso, lookbackDays, jobs };
}

export function buildLoadSimulationData({
	subscriberCount = 100,
	jobCount = 330,
	cutoffIso = DEFAULT_CUTOFF,
	lookbackDays = DEFAULT_LOOKBACK_DAYS,
	seed = 42,
} = {}) {
	const priorCutoff = isoMinusDays(cutoffIso, lookbackDays);
	const rng = createRng(seed);
	const jobs = Array.from({ length: jobCount }, (_, i) => {
		const useResearch = i < Math.round(jobCount * 0.27);
		const pool = useResearch ? SYNTHETIC_RESEARCH_ORGS : SYNTHETIC_OTHER_ORGS;
		const employer = pool[Math.floor(rng() * pool.length)];
		const dept = useResearch ? "Research" : SYNTHETIC_DEPARTMENTS[1 + (i % (SYNTHETIC_DEPARTMENTS.length - 1))];
		const offsetMinutes = 1 + Math.floor(rng() * lookbackDays * 1440);
		return makeJob(`sim-job-${String(i + 1).padStart(5, "0")}`, cutoffIso, offsetMinutes, {
			org: employer.org,
			job_title: `${SYNTHETIC_TITLES[i % SYNTHETIC_TITLES.length]} ${i + 1}`,
			location: [employer.loc],
			department: dept,
			job_posting_date: dateOnlyMinusDays(cutoffIso, Math.floor(offsetMinutes / 1440)),
		});
	});

	const alertTemplates = [
		[{ kind: "all", value: "", label: "jobs", last_cutoff_at: priorCutoff }],
		[{ kind: "field", value: "research", label: "research jobs", last_cutoff_at: priorCutoff }],
		[{ kind: "state", value: "florida", label: "jobs in Florida", last_cutoff_at: priorCutoff }],
		[
			{ kind: "field", value: "research", label: "research jobs", last_cutoff_at: priorCutoff },
			{ kind: "state", value: "ohio", label: "jobs in Ohio", last_cutoff_at: priorCutoff },
		],
		[{ kind: "employer", value: "university-of-florida", label: "jobs at University of Florida", last_cutoff_at: priorCutoff }],
		[{ kind: "state", value: "wyoming", label: "jobs in Wyoming", last_cutoff_at: priorCutoff }], // sparse/empty
	];

	const subscribers = Array.from({ length: subscriberCount }, (_, i) => ({
		subscriberId: `sim-sub-${String(i + 1).padStart(5, "0")}`,
		email: `sim-${String(i + 1).padStart(5, "0")}@example.invalid`,
		alerts: alertTemplates[i % alertTemplates.length],
	}));

	return { cutoffIso, lookbackDays, jobs, subscribers };
}
