import { describe, expect, it } from "vitest";
import { COLORS, departmentStyle } from "@/lib/departmentColors";
import { contrastRatio } from "../../scripts/ui-check.mjs";

const rgb = (colour: string) => [1, 3, 5].map((start) => parseInt(colour.slice(start, start + 2), 16));

// "data" and "data & analytics" are two names for one department.
const departmentOf = (name: string) => name.split(" & ")[0];

const styles = [...Object.keys(COLORS), "unknown department"].map((name) => ({ name, ...departmentStyle(name) }));

describe("departmentStyle", () => {
	it.each(styles)("$name text reaches 4.5:1 on its background", ({ backgroundColor, color }) => {
		expect(contrastRatio(rgb(color), rgb(backgroundColor))).toBeGreaterThanOrEqual(4.5);
	});

	// Education and IT once used one blue on two near-identical tints, so the text colour must differ too.
	it.each([
		["pair", styles],
		["text colour", styles.filter(({ name }) => name in COLORS)],
	])("gives no two departments the same %s", (part, checked) => {
		const users = new Map<string, Set<string>>();
		for (const { name, backgroundColor, color } of checked) {
			const key = part === "pair" ? `${backgroundColor} ${color}` : color;
			users.set(key, (users.get(key) ?? new Set()).add(departmentOf(name)));
		}
		expect([...users.values()].filter((departments) => departments.size > 1).map((departments) => [...departments])).toEqual([]);
	});
});
