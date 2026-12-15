/**
 * The only link between `company.name` and `job.org`, which have no shared key. Job counts and the
 * employer filter both depend on it. Apostrophes go first, so "Children's" matches "Childrens".
 */
export function normalizeOrgName(value: string | null | undefined): string {
	if (!value) return "";

	return value
		.toLowerCase()
		.replace(/['’ʼ]/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
		.replace(/^the /, "");
}

/**
 * The most common spelling of each employer, keyed by normalized name.
 * On a tie, caseFirst picks "Yale University" over "yale university".
 */
export function pickOrgRepresentatives(
	orgs: ReadonlyArray<string | null | undefined>
): Map<string, string> {
	const variantCounts = new Map<string, Map<string, number>>();

	for (const org of orgs) {
		const key = normalizeOrgName(org);
		if (!key) continue;

		const raw = String(org).trim();
		const variants = variantCounts.get(key) ?? new Map<string, number>();
		variants.set(raw, (variants.get(raw) ?? 0) + 1);
		variantCounts.set(key, variants);
	}

	const representatives = new Map<string, string>();
	for (const [key, variants] of variantCounts) {
		const best = [...variants.entries()].sort((a, b) => {
			const byCount = b[1] - a[1];
			if (byCount !== 0) return byCount;
			return a[0].localeCompare(b[0], "en", { caseFirst: "upper" });
		})[0][0];
		representatives.set(key, best);
	}

	return representatives;
}
