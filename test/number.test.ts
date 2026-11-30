import { describe, expect, it } from "vitest";

import { readNumber } from "@/number";

describe("readNumber", () => {
	it("reads whole numbers, fractions and exponents", () => {
		expect(["2", "1.5", "1e3", "-4"].map(readNumber)).toEqual([2, 1.5, 1_000, -4]);
	});

	it("gives null for empty or blank text, which Number would read as 0", () => {
		expect(["", " "].map(readNumber)).toEqual([null, null]);
	});

	it("gives null for text that is no number", () => {
		expect(["fast", "1.5.2"].map(readNumber)).toEqual([null, null]);
	});
});
