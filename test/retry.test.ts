import { HttpError, toHttpError } from "@test/errors";
import { buildEager, buildFlaky } from "@test/flaky";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RetryPolicy } from "@/policy";
import { toError } from "@/result";
import { retry } from "@/retry";

/** Three attempts, 500 ms after the first failure, doubling, up to 5 s. */
const POLICY: RetryPolicy = {
	maximumAttempts: 3,
	initialInterval: "500ms",
	backoffCoefficient: 2,
	maximumInterval: "5s",
};

describe("retry", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("tries again after each wait, growing, and gives the first success", async () => {
		const flaky = buildFlaky(2);

		const retried = retry(flaky.fn, POLICY, toError);
		await vi.advanceTimersByTimeAsync(0);
		expect(flaky.calls.count).toBe(1);
		// The 1st wait: 500 ms.
		await vi.advanceTimersByTimeAsync(499);
		expect(flaky.calls.count).toBe(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(flaky.calls.count).toBe(2);
		// The 2nd wait: 500 × 2 = 1,000 ms.
		await vi.advanceTimersByTimeAsync(999);
		expect(flaky.calls.count).toBe(2);
		await vi.advanceTimersByTimeAsync(1);

		expect((await retried).unwrap()).toBe("done");
		expect(flaky.calls.count).toBe(3);
	});

	it("gives the last failure once the attempts run out", async () => {
		const flaky = buildFlaky(5);

		const retried = retry(flaky.fn, POLICY, toError);
		await vi.advanceTimersByTimeAsync(500 + 1_000);

		expect((await retried).error()?.message).toBe("failure 3");
		expect(flaky.calls.count).toBe(3);
	});

	it("converts each failure once, giving the last as the converter made it", async () => {
		const flaky = buildFlaky(5);
		const convert = vi.fn(toHttpError);

		const retried = retry(flaky.fn, POLICY, convert);
		await vi.advanceTimersByTimeAsync(500 + 1_000);
		const error = (await retried).error();

		expect(error).toBeInstanceOf(HttpError);
		expect(error?.cause).toMatchObject({ message: "failure 3" });
		expect(convert).toHaveBeenCalledTimes(3);
	});

	it("waits for nothing when it succeeds at once, or has one attempt only", async () => {
		const once = buildFlaky(1);

		expect((await retry(buildFlaky(0).fn, POLICY, toError)).unwrap()).toBe("done");
		expect((await retry(once.fn, { ...POLICY, maximumAttempts: 1 }, toError)).errored()).toBe(true);
		expect(once.calls.count).toBe(1);
	});

	it("tries again after a throw before the promise exists", async () => {
		const eager = buildEager(1);

		const retried = retry(eager.fn, POLICY, toError);
		await vi.advanceTimersByTimeAsync(500);

		expect((await retried).unwrap()).toBe("done");
		expect(eager.calls.count).toBe(2);
	});

	it("unwraps in one step", async () => {
		const unwrapped = retry(buildFlaky(1).fn, POLICY, toError).unwrap();
		await vi.advanceTimersByTimeAsync(500);

		await expect(unwrapped).resolves.toBe("done");
	});

	it("holds the growing wait at the maximum", async () => {
		const flaky = buildFlaky(5);

		const retried = retry(flaky.fn, { ...POLICY, maximumAttempts: 6 }, toError);
		// 500 × 2⁰ + × 2¹ + × 2² + × 2³ = 500 + 1,000 + 2,000 + 4,000 = 7,500 ms for four waits.
		await vi.advanceTimersByTimeAsync(7_500);
		expect(flaky.calls.count).toBe(5);
		// The 5th wait: 500 × 2⁴ = 8,000, held at 5,000 ms.
		await vi.advanceTimersByTimeAsync(4_999);
		expect(flaky.calls.count).toBe(5);
		await vi.advanceTimersByTimeAsync(1);

		expect((await retried).unwrap()).toBe("done");
		expect(flaky.calls.count).toBe(6);
	});

	it("waits the same each time with a coefficient of 1, and takes milliseconds as numbers", async () => {
		const flaky = buildFlaky(2);
		const policy: RetryPolicy = {
			maximumAttempts: 3,
			initialInterval: 2_000,
			backoffCoefficient: 1,
			maximumInterval: 2_000,
		};

		const retried = retry(flaky.fn, policy, toError);
		await vi.advanceTimersByTimeAsync(2_000);
		expect(flaky.calls.count).toBe(2);
		await vi.advanceTimersByTimeAsync(1_999);
		expect(flaky.calls.count).toBe(2);
		await vi.advanceTimersByTimeAsync(1);

		expect((await retried).unwrap()).toBe("done");
	});

	it("takes the policy as a shorthand", async () => {
		const flaky = buildFlaky(3);

		const retried = retry(flaky.fn, "5x/1m/2/2m", toError);
		// 1 min after the 1st failure, then 1 × 2 = 2 min, then 2 × 2 = 4 held at 2 min.
		await vi.advanceTimersByTimeAsync(60_000 + 120_000);
		expect(flaky.calls.count).toBe(3);
		await vi.advanceTimersByTimeAsync(119_999);
		expect(flaky.calls.count).toBe(3);
		await vi.advanceTimersByTimeAsync(1);

		expect((await retried).unwrap()).toBe("done");
		expect(flaky.calls.count).toBe(4);
	});

	it("throws at once for an invalid policy, never calling the function", () => {
		const flaky = buildFlaky(0);

		// @ts-expect-error untyped code can pass any string
		expect(() => retry(flaky.fn, "5x/1m/2", toError)).toThrow('Not a retry policy: "5x/1m/2"');
		// @ts-expect-error untyped code can pass any string
		expect(() => retry(flaky.fn, { ...POLICY, initialInterval: "soon" }, toError)).toThrow(
			'Not a duration: "soon"',
		);
		expect(flaky.calls.count).toBe(0);
	});
});
