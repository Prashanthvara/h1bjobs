import { describe, expect, it } from "vitest";
import { MAX_VISIBLE_OPTIONS, getVisibleOptions } from "@/lib/comboboxOptions";

const skills = Array.from({ length: 2253 }, (_, i) => ({
	value: `skill-${i}`,
	label: `Skill ${i} (1)`,
}));

describe("getVisibleOptions", () => {
	it("caps a long list and reports how many matched", () => {
		const { visible, total } = getVisibleOptions(skills, "");
		expect(visible).toEqual(skills.slice(0, MAX_VISIBLE_OPTIONS));
		expect(total).toBe(2253);
	});

	it("returns a short list whole, in its original order", () => {
		const short = skills.slice(0, 17);
		expect(getVisibleOptions(short, "")).toEqual({ visible: short, total: 17 });
	});

	it("searches every option, not just the ones shown before typing", () => {
		const { visible, total } = getVisibleOptions(skills, "skill 2252");
		expect(visible.map((option) => option.value)).toEqual(["skill-2252"]);
		expect(total).toBe(1);
	});

	it("ignores case and surrounding whitespace in the query", () => {
		expect(getVisibleOptions(skills, "  SKILL 2252 ").total).toBe(1);
	});

	it("caps search results too", () => {
		const { visible, total } = getVisibleOptions(skills, "skill");
		expect(visible).toHaveLength(MAX_VISIBLE_OPTIONS);
		expect(total).toBe(2253);
	});

	it("returns nothing when nothing matches", () => {
		expect(getVisibleOptions(skills, "zzz", "skill-3")).toEqual({ visible: [], total: 0 });
	});

	it("pins a selected option that the cap would have hidden", () => {
		const { visible } = getVisibleOptions(skills, "", "skill-2000");
		expect(visible).toHaveLength(MAX_VISIBLE_OPTIONS);
		expect(visible[0].value).toBe("skill-2000");
		expect(visible[1].value).toBe("skill-0");
	});

	it("leaves a selected option in place when it is already shown", () => {
		expect(getVisibleOptions(skills, "", "skill-3").visible).toEqual(
			skills.slice(0, MAX_VISIBLE_OPTIONS)
		);
	});

	it("does not pin a selected option that fails the search", () => {
		const { visible } = getVisibleOptions(skills, "skill 1", "skill-2000");
		expect(visible.some((option) => option.value === "skill-2000")).toBe(false);
	});
});
