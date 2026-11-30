import { describe, expect, it } from "vitest";

import * as entry from "@/index";

describe("the package's entry", () => {
	it("exports safe and retryInterval as values, and nothing else: the rest are types", () => {
		expect(Object.keys(entry).sort()).toEqual(["retryInterval", "safe"]);
		expect(entry.safe(() => 1).unwrap()).toBe(1);
	});
});
