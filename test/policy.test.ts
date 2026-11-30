import { describe, expect, it } from "vitest";

import { computeWait, type RetryPolicy, readPolicy } from "@/policy";

/** Three attempts, 500 ms after the first failure, doubling, up to 5 s. */
const POLICY: RetryPolicy = {
	maximumAttempts: 3,
	initialInterval: "500ms",
	backoffCoefficient: 2,
	maximumInterval: "5s",
};

describe("readPolicy, given a policy in full", () => {
	it("keeps it, its intervals in milliseconds", () => {
		expect(readPolicy(POLICY)).toEqual({
			maximumAttempts: 3,
			initialInterval: 500,
			backoffCoefficient: 2,
			maximumInterval: 5_000,
		});
	});

	it("throws for an interval that is no duration", () => {
		// @ts-expect-error untyped code can pass any string
		expect(() => readPolicy({ ...POLICY, maximumInterval: "later" })).toThrow(
			'Not a duration: "later"',
		);
	});
});

describe("readPolicy, given a shorthand", () => {
	it("reads attempts / initial interval / coefficient / maximum interval", () => {
		// 1 × 60,000 and 2 × 60,000.
		expect(readPolicy("5x/1m/2/2m")).toEqual({
			maximumAttempts: 5,
			initialInterval: 60_000,
			backoffCoefficient: 2,
			maximumInterval: 120_000,
		});
	});

	it("reads fractions and every unit", () => {
		// 0.5 × 1,000; 1.5 × 3,600,000.
		expect(readPolicy("10x/0.5s/1.5/1.5h")).toEqual({
			maximumAttempts: 10,
			initialInterval: 500,
			backoffCoefficient: 1.5,
			maximumInterval: 5_400_000,
		});
	});

	it("throws for too few or too many parts", () => {
		// @ts-expect-error untyped code can pass any string
		expect(() => readPolicy("5x/1m/2")).toThrow('Not a retry policy: "5x/1m/2"');
		// @ts-expect-error untyped code can pass any string
		expect(() => readPolicy("5x/1m/2/2m/1")).toThrow('Not a retry policy: "5x/1m/2/2m/1"');
	});

	it("throws for attempts without their x, or an x without its number", () => {
		// @ts-expect-error the attempts have no "x"
		expect(() => readPolicy("5/1m/2/2m")).toThrow('Not a retry policy: "5/1m/2/2m"');
		// @ts-expect-error the attempts are an "x" alone
		expect(() => readPolicy("x/1m/2/2m")).toThrow('Not a retry policy: "x/1m/2/2m"');
	});

	it("throws for each part that is not what it should be", () => {
		// @ts-expect-error the attempts are no number
		expect(() => readPolicy("fivex/1m/2/2m")).toThrow('Not a retry policy: "fivex/1m/2/2m"');
		// @ts-expect-error the initial interval is no duration
		expect(() => readPolicy("5x/soon/2/2m")).toThrow('Not a retry policy: "5x/soon/2/2m"');
		// @ts-expect-error the coefficient is no number
		expect(() => readPolicy("5x/1m/twice/2m")).toThrow('Not a retry policy: "5x/1m/twice/2m"');
		// @ts-expect-error the maximum interval has no unit
		expect(() => readPolicy("5x/1m/2/1000")).toThrow('Not a retry policy: "5x/1m/2/1000"');
		// @ts-expect-error the initial interval is empty
		expect(() => readPolicy("5x//2/2m")).toThrow('Not a retry policy: "5x//2/2m"');
	});
});

describe("computeWait", () => {
	it("grows the first wait by the coefficient each failure, held at the maximum", () => {
		const policy: RetryPolicy = { ...POLICY, maximumAttempts: 10 };

		// 500 × 2⁰, × 2¹, × 2², × 2³ = 4,000, × 2⁴ = 8,000 held at 5,000.
		expect([1, 2, 3, 4, 5].map((attempt) => computeWait({ policy, attempt }))).toEqual([
			500, 1_000, 2_000, 4_000, 5_000,
		]);
	});

	it("waits the same each time with a coefficient of 1, and takes milliseconds as numbers", () => {
		const policy: RetryPolicy = {
			maximumAttempts: 5,
			initialInterval: 2_000,
			backoffCoefficient: 1,
			maximumInterval: 2_000,
		};

		expect([1, 4].map((attempt) => computeWait({ policy, attempt }))).toEqual([2_000, 2_000]);
	});
});
