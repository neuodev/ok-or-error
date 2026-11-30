import { describe, expect, it } from "vitest";

import * as entry from "@/index";

describe("the package's entry", () => {
	it("exports createSafe and safe as its values: the rest are types", () => {
		expect(Object.keys(entry).sort()).toEqual(["createSafe", "safe"]);
		expect(entry.safe(() => 1).unwrap()).toBe(1);
		expect(
			entry
				.createSafe((thrown) => new Error(String(thrown)))(() => 1)
				.unwrap(),
		).toBe(1);
	});
});
