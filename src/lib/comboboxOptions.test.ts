import { describe, expect, it } from "vitest";
import { MAX_VISIBLE_OPTIONS, getVisibleOptions } from "./comboboxOptions";

const skills = Array.from({ length: 2000 }, (_, i) => ({ value: `skill-${i}`, label: `Skill ${i} (1)` }));

describe("getVisibleOptions", () => {
	it("caps the list but searches every option", () => {
		expect(getVisibleOptions(skills, "")).toEqual({ visible: skills.slice(0, MAX_VISIBLE_OPTIONS), total: 2000 });
		expect(getVisibleOptions(skills, " SKILL 1999 ")).toEqual({ visible: [skills[1999]], total: 1 });
	});

	it("moves a selected option to the top only when the cap would hide it", () => {
		const values = (selected: string) => getVisibleOptions(skills, "", selected).visible.map((o) => o.value);
		expect(values("skill-1500").slice(0, 2)).toEqual(["skill-1500", "skill-0"]);
		expect(values("skill-1500")).toHaveLength(MAX_VISIBLE_OPTIONS);
		expect(values("skill-3")[0]).toBe("skill-0");
	});
});
