import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Duration, readDuration, sleep, toMs } from "@/time";

describe("readDuration", () => {
	it("reads text with its unit into milliseconds", () => {
		// 1.5 × 60,000; 2 × 1,000.
		expect(["1.5m", "2s"].map(readDuration)).toEqual([90_000, 2_000]);
	});

	it("gives null for text with no unit, no amount, a blank amount, or one that is no number", () => {
		expect(["1000", "ms", " s", "fasts"].map(readDuration)).toEqual([null, null, null, null]);
	});
});

describe("toMs", () => {
	it("takes a number as milliseconds already", () => {
		expect(toMs(2_000)).toBe(2_000);
		expect(toMs(0)).toBe(0);
	});

	it("reads each unit, fractions included", () => {
		const durations: Duration[] = ["500ms", "2s", "1.5m", "1h", "1d"];

		// 500; 2 × 1,000; 1.5 × 60,000; 1 × 3,600,000; 1 × 86,400,000.
		expect(durations.map(toMs)).toEqual([500, 2_000, 90_000, 3_600_000, 86_400_000]);
	});

	it("reads milliseconds as such, never as minutes and a stray s", () => {
		expect(toMs("5ms")).toBe(5);
		expect(toMs("5m")).toBe(300_000);
	});

	it("throws for text with no unit, no amount, or an amount that is no number", () => {
		// @ts-expect-error untyped code can pass any string
		expect(() => toMs("soon")).toThrow('Not a duration: "soon"');
		// @ts-expect-error untyped code can pass any string
		expect(() => toMs("ms")).toThrow('Not a duration: "ms"');
		// @ts-expect-error untyped code can pass any string
		expect(() => toMs("fasts")).toThrow('Not a duration: "fasts"');
	});
});

describe("sleep", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("resolves once the duration has passed, and not before", async () => {
		const state = { woke: false };
		const slept = sleep("2s").then(() => {
			state.woke = true;
		});

		await vi.advanceTimersByTimeAsync(1_999);
		expect(state.woke).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		await slept;
		expect(state.woke).toBe(true);
	});

	it("takes milliseconds as a number", async () => {
		const slept = sleep(500);

		await vi.advanceTimersByTimeAsync(500);
		await expect(slept).resolves.toBeUndefined();
	});

	it("rejects, rather than waiting, for text that is no duration", async () => {
		// @ts-expect-error untyped code can pass any string
		await expect(sleep("soon")).rejects.toThrow('Not a duration: "soon"');
	});
});

describe("sleep, on the real clock", () => {
	/**
	 * How much earlier than asked a real timer may fire, in ms: Node rounds timers to whole
	 * milliseconds, so a 20 ms wait can be measured as 19.x ms.
	 */
	const TIMER_SLACK_MS = 2;

	it("waits out the duration on the runtime's own timer", async () => {
		const start = performance.now();
		await sleep("20ms");

		expect(performance.now() - start).toBeGreaterThanOrEqual(20 - TIMER_SLACK_MS);
	});
});
