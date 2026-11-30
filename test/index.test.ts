import { describe, expect, it } from "vitest";

import * as entry from "@/index";

describe("the package's entry", () => {
	it("exports safe as its one value: the rest are types", () => {
		expect(Object.keys(entry)).toEqual(["safe"]);
		expect(entry.safe(() => 1).unwrap()).toBe(1);
	});
});
