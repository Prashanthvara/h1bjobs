export const STATE_NAMES: Record<string, string> = {
	AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
	CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho",
	IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
	ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi",
	MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
	NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
	OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
	TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
	WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", DC: "District of Columbia",
};

export interface FacetOption {
	value: string;
	label: string;
	count?: number;
}

export interface FacetGroup {
	label: string;
	/** The state first, then its cities. */
	options: FacetOption[];
}

export function splitList(value: string[] | string | null | undefined): string[] {
	const items = Array.isArray(value)
		? value.flatMap((item) => (item == null ? [] : [String(item)]))
		: (value ?? "").split(",");
	return items.map((item) => item.trim()).filter(Boolean);
}

export function stateNameForCode(code: string | null | undefined): string | null {
	if (!code) return null;
	const upper = code.trim().toUpperCase();
	return Object.hasOwn(STATE_NAMES, upper) ? STATE_NAMES[upper] : null;
}

export function stateCodeForName(name: string | null | undefined): string | null {
	if (!name) return null;
	const normalized = name.trim().toLowerCase();
	for (const [code, label] of Object.entries(STATE_NAMES)) {
		if (label.toLowerCase() === normalized) return code;
	}
	return null;
}

/**
 * Parses a valid two-letter US state code from comma or dash location formats,
 * e.g. "Ann Arbor, MI", "Hybrid - Baltimore, MD", "Remote - OH", "Remote – OH".
 */
export function parseStateCode(location: string | null | undefined): string | null {
	if (!location) return null;
	const code = location.trim().match(/(?:,\s*|\s+[-–]\s+)([A-Z]{2})$/)?.[1];
	return code && Object.hasOwn(STATE_NAMES, code) ? code : null;
}

export function countValues(values: Iterable<string>): Map<string, number> {
	const counts = new Map<string, number>();
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
	return counts;
}

/** Most frequent first, then alphabetical. */
export function countedOptions(values: string[]): FacetOption[] {
	return [...countValues(values)]
		.sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))
		.map(([value, count]) => ({ value, label: `${value} (${count})` }));
}

/** Counts are distinct rows, so a state's count is not the sum of its cities. */
export function locationGroups(rows: string[][], withCounts = false): FacetGroup[] {
	const cities = countValues(rows.flatMap((row) => [...new Set(row)]));
	const states = countValues(
		rows.flatMap((row) => [...new Set(row.map(parseStateCode).filter((code): code is string => code !== null))])
	);
	const option = (value: string, label: string, count?: number): FacetOption =>
		withCounts ? { value, label, count } : { value, label };

	return [...states.keys()].sort().map((code) => {
		const label = STATE_NAMES[code] ?? code;
		return {
			label,
			options: [
				option(`state:${code}`, label, states.get(code)),
				...[...cities.keys()]
					.filter((city) => parseStateCode(city) === code)
					.sort()
					.map((city) => option(`city:${city}`, city, cities.get(city))),
			],
		};
	});
}
