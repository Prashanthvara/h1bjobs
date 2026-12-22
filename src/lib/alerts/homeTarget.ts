import { fieldStateLabel, labelFor } from "@/lib/alerts/target";
import type { AlertTarget } from "@/lib/alerts/types";
import { parseStateCode, stateCodeForName, stateNameForCode } from "@/lib/facets";
import type { JobFilterState } from "@/lib/jobTypes";
import { PREFIXES, type LandingPage } from "@/lib/landingPages";
import { normalizeOrgName } from "@/lib/orgName";

type HomeFilters = Partial<Omit<JobFilterState, "department" | "org">> & {
	department?: string | string[];
	org?: string | string[];
};

export type AlertAlternative = AlertTarget & {
	description?: string;
};

export type AlertResolution =
	| {
			status: "exact";
			target: AlertTarget;
			/** True when both criteria are valid but currently have zero matching jobs. */
			noCurrentMatches?: boolean;
	  }
	| {
			status: "choose";
			unsupported: string[];
			reason: string;
			alternatives: AlertAlternative[];
			dateRangeDropped?: boolean;
			requiresAcceptance?: boolean;
	  }
	| {
			status: "unsupported";
			unsupported: string[];
			reason: string;
			alternatives: AlertAlternative[];
	  };

const ALL_TARGET: AlertTarget = { kind: "all", value: "", label: labelFor("all", "") };

export function pageAlertTarget({ kind, name, path }: LandingPage): AlertTarget {
	return { kind, value: path.slice(PREFIXES[kind].length), label: labelFor(kind, name) };
}

function values(filter?: string | string[]) {
	return (Array.isArray(filter) ? filter : filter ? [filter] : [])
		.map((item) => item.trim())
		.filter(Boolean);
}

function findPage(pages: LandingPage[], kind: LandingPage["kind"], name: string): LandingPage | undefined {
	const key = normalizeOrgName(name);
	if (!key) return undefined;
	return pages.find((page) => page.kind === kind && normalizeOrgName(page.name) === key);
}

function addUniquePage(list: LandingPage[], page: LandingPage | undefined) {
	if (!page) return;
	if (!list.some((existing) => existing.kind === page.kind && existing.path === page.path)) {
		list.push(page);
	}
}

function addUniqueAlternative(list: AlertAlternative[], alt: AlertAlternative) {
	if (!list.some((existing) => existing.kind === alt.kind && existing.value === alt.value)) {
		list.push(alt);
	}
}

function buildFieldStateTarget(field: LandingPage, state: LandingPage): AlertTarget {
	const fieldSlug = field.path.slice(PREFIXES.field.length);
	const stateSlug = state.path.slice(PREFIXES.state.length);
	return {
		kind: "field_state",
		value: `${fieldSlug}/${stateSlug}`,
		label: fieldStateLabel(field.name, state.name),
	};
}

function formatUnsupportedList(items: string[]): string {
	if (items.length === 1) return items[0];
	if (items.length === 2) return `${items[0]} and ${items[1]}`;
	return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

/**
 * Resolves homepage filters into an explicit alert outcome without ever silently
 * broadening an unsupported search into "all jobs".
 */
export function resolveHomeAlert(
	filters: HomeFilters,
	pages: LandingPage[],
	options: { matchCount?: number } = {},
): AlertResolution {
	const search = filters.search?.trim() ?? "";
	const keyword = filters.keyword?.trim() ?? "";
	const dateRange = filters.dateRange;
	const departments = values(filters.department);
	const orgs = values(filters.org);
	const locations = (filters.locations ?? []).map((item) => item.trim()).filter(Boolean);

	const hasAnyFilter = Boolean(
		search || keyword || dateRange || departments.length || orgs.length || locations.length
	);
	if (!hasAnyFilter) {
		return { status: "exact", target: ALL_TARGET };
	}

	const unsupported: string[] = [];
	const fieldPages: LandingPage[] = [];
	const statePages: LandingPage[] = [];
	const employerPages: LandingPage[] = [];
	let hasCityFilter = false;
	let hasInvalidLocation = false;

	for (const dep of departments) {
		const page = findPage(pages, "field", dep);
		if (page) addUniquePage(fieldPages, page);
		else unsupported.push(`field "${dep}"`);
	}

	for (const org of orgs) {
		const page = findPage(pages, "employer", org);
		if (page) addUniquePage(employerPages, page);
		else unsupported.push(`employer "${org}"`);
	}

	for (const location of locations) {
		if (location.startsWith("state:")) {
			const code = location.slice("state:".length).trim().toUpperCase();
			const stateName = stateNameForCode(code);
			if (!stateName) {
				hasInvalidLocation = true;
				unsupported.push(`location "${location}"`);
				continue;
			}
			const page = findPage(pages, "state", stateName);
			if (page) addUniquePage(statePages, page);
			else {
				hasInvalidLocation = true;
				unsupported.push(`state "${stateName}"`);
			}
		} else if (location.startsWith("city:")) {
			hasCityFilter = true;
			const city = location.slice("city:".length).trim();
			unsupported.push(`city "${city}"`);
			const code = parseStateCode(city);
			const stateName = code ? stateNameForCode(code) : null;
			if (stateName) addUniquePage(statePages, findPage(pages, "state", stateName));
		} else {
			hasInvalidLocation = true;
			unsupported.push(`location "${location}"`);
		}
	}

	if (search) unsupported.push(`search "${search}"`);
	if (keyword) unsupported.push(`skill "${keyword}"`);
	if (dateRange) unsupported.push("date range filter");

	const noCurrentMatches = options.matchCount === 0;

	if (unsupported.length === 0) {
		if (fieldPages.length === 1 && statePages.length === 0 && employerPages.length === 0) {
			return { status: "exact", target: pageAlertTarget(fieldPages[0]), ...(noCurrentMatches && { noCurrentMatches }) };
		}
		if (statePages.length === 1 && fieldPages.length === 0 && employerPages.length === 0) {
			return { status: "exact", target: pageAlertTarget(statePages[0]), ...(noCurrentMatches && { noCurrentMatches }) };
		}
		if (employerPages.length === 1 && fieldPages.length === 0 && statePages.length === 0) {
			return { status: "exact", target: pageAlertTarget(employerPages[0]), ...(noCurrentMatches && { noCurrentMatches }) };
		}
		if (fieldPages.length === 1 && statePages.length === 1 && employerPages.length === 0) {
			return {
				status: "exact",
				target: buildFieldStateTarget(fieldPages[0], statePages[0]),
				...(noCurrentMatches && { noCurrentMatches }),
			};
		}
	}

	const alternatives: AlertAlternative[] = [];
	const dateRangeDropped = Boolean(dateRange);
	const hasOnlyDateRange = dateRangeDropped && unsupported.length === 1;

	// If valid field+state pairs exist, prefer those specific combinations first.
	if (fieldPages.length > 0 && statePages.length > 0) {
		for (const field of fieldPages) {
			for (const state of statePages) {
				addUniqueAlternative(alternatives, buildFieldStateTarget(field, state));
			}
		}
	}

	// Offer individual fields/states/employers when there isn't a single exact field+state match
	// covering the visitor's supported selections.
	const singleFieldStateCoversAll =
		fieldPages.length === 1 && statePages.length === 1 && employerPages.length === 0;

	if (!singleFieldStateCoversAll) {
		for (const field of fieldPages) {
			if (fieldPages.length === 1 && statePages.length === 0 && employerPages.length === 0) {
				addUniqueAlternative(alternatives, {
					...pageAlertTarget(field),
					description: `All ${field.name.toLowerCase()} jobs`,
				});
			} else {
				addUniqueAlternative(alternatives, pageAlertTarget(field));
			}
		}
		for (const state of statePages) {
			addUniqueAlternative(alternatives, pageAlertTarget(state));
		}
		for (const employer of employerPages) {
			addUniqueAlternative(alternatives, {
				...pageAlertTarget(employer),
				...(hasOnlyDateRange && { description: "Future emails contain newly found jobs." }),
			});
		}
	}

	if (alternatives.length === 0) {
		return {
			status: "unsupported",
			unsupported,
			reason: unsupported.length
				? `Alerts can't save ${formatUnsupportedList(unsupported)} yet. Clear those filters or pick a supported field, state, or employer.`
				: "This combination can't be saved as an alert yet. Clear filters or pick a supported field, state, or employer.",
			alternatives: [],
		};
	}

	let reason: string;
	if (hasOnlyDateRange) {
		reason = "Alerts can't save a date range filter. Future emails contain newly found jobs matching your selection.";
	} else if (unsupported.length > 0 && hasCityFilter && !hasInvalidLocation && statePages.length > 0) {
		reason = `Alerts can't save ${formatUnsupportedList(unsupported)} yet. Choose a supported state alert instead.`;
	} else if (unsupported.length > 0) {
		reason = `Alerts can't save ${formatUnsupportedList(unsupported)} yet. Choose a supported alert below or cancel.`;
	} else if (fieldPages.length > 0 && employerPages.length > 0) {
		reason = "Alerts can't combine a field and an employer yet. Choose which one to follow.";
	} else if (statePages.length > 0 && employerPages.length > 0) {
		reason = "Alerts can't combine a state and an employer yet. Choose which one to follow.";
	} else if (statePages.length > 1) {
		reason = "Alerts follow one state at a time. Choose which state to follow.";
	} else if (fieldPages.length > 1) {
		reason = "Alerts follow one field at a time. Choose which field to follow.";
	} else if (employerPages.length > 1) {
		reason = "Alerts follow one employer at a time. Choose which employer to follow.";
	} else {
		reason = "Choose a supported alert below or cancel.";
	}

	return {
		status: "choose",
		unsupported,
		reason,
		alternatives,
		...(dateRangeDropped && { dateRangeDropped: true }),
		...(dateRangeDropped && { requiresAcceptance: true }),
	};
}

/**
 * Merges a landing page's fixed criterion with its local filters before resolving the alert.
 */
export function resolveLandingAlert(
	page: LandingPage,
	filters: HomeFilters,
	pages: LandingPage[],
	options: { matchCount?: number } = {},
): AlertResolution {
	const merged: HomeFilters = {
		...filters,
		locations: [...(filters.locations ?? [])],
	};

	if (page.kind === "field") {
		merged.department = page.name;
	} else if (page.kind === "state") {
		const code = stateCodeForName(page.name);
		if (code && !merged.locations!.includes(`state:${code}`)) {
			merged.locations!.push(`state:${code}`);
		}
	} else if (page.kind === "employer") {
		merged.org = page.name;
	}

	return resolveHomeAlert(merged, pages, options);
}

/**
 * Returns the exact alert target for `filters`, or `null` if saving would require broadening
 * or an explicit user choice.
 */
export function homeAlertTarget(filters: HomeFilters, pages: LandingPage[]): AlertTarget | null {
	const resolved = resolveHomeAlert(filters, pages);
	return resolved.status === "exact" ? resolved.target : null;
}
