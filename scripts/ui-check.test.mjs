import { describe, expect, it } from "vitest";
import { blend, contrastRatio, minContrast } from "./ui-check.mjs";

describe("contrast rules used by ui:check", () => {
	it("measures contrast either way round", () => {
		expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
		expect(contrastRatio([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 5);
		expect(contrastRatio([119, 119, 119], [255, 255, 255])).toBeCloseTo(4.48, 2);
	});

	it("paints see-through colours over what is behind them", () => {
		expect(blend([0, 0, 0, 0.5], [255, 255, 255])).toEqual([128, 128, 128]);
	});

	it("asks less of large text", () => {
		expect(minContrast(16, 700)).toBe(4.5);
		expect(minContrast(20, 700)).toBe(3);
		expect(minContrast(28, 400)).toBe(3);
	});
});
