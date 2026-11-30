/**
 * Trying a call again after it fails, waiting longer each time, as Temporal's retry policy does: what
 * `safe` does when given a function and a policy.
 */
import { type SafePromise, settle, settleCall } from "@/settle";
import { type Duration, msOf, sleep } from "@/time";

/**
 * How to try again: how many attempts in all, and how long to wait after each failure, the first wait
 * growing by the coefficient each time, up to the maximum:
 *   { maximumAttempts: 3, initialInterval: "500ms", backoffCoefficient: 2, maximumInterval: "5s" }
 *     → waits 500 ms after the 1st failure, 1 s after the 2nd; the 3rd is the last
 *   { maximumAttempts: 5, initialInterval: "2s", backoffCoefficient: 1, maximumInterval: "2s" }
 *     → waits 2 s after each of the first four failures
 */
export type RetryPolicy = {
	/** Attempts in all, the first included: 1 never tries again. */
	maximumAttempts: number;
	/** The wait after the first failure: "500ms", "2s". */
	initialInterval: Duration;
	/** What each wait is multiplied by for the next: 2 doubles it, 1 keeps it. */
	backoffCoefficient: number;
	/** The longest a wait grows to: "5s". */
	maximumInterval: Duration;
};

/**
 * Calls `fn` until it succeeds or the attempts run out: the first success, or the last failure.
 *
 *   3 attempts: fails, fails, succeeds → its value, after waits of 500 and 1,000 ms
 *   3 attempts: fails three times      → the third failure, after the same two waits
 *   1 attempt: fails                   → that failure, at once
 */
export function retry(fn: () => unknown, policy: RetryPolicy): SafePromise<unknown> {
	return settle(attemptFrom({ fn, policy, attempt: 1 }));
}

/**
 * Makes attempt number `attempt`, and the ones after it while they fail: its value, or a rejection
 * with the last failure, for `retry` to settle.
 */
async function attemptFrom({
	fn,
	policy,
	attempt,
}: {
	/** What is tried. */
	fn: () => unknown;
	/** How to try again. */
	policy: RetryPolicy;
	/** The attempt to make, from 1. */
	attempt: number;
}): Promise<unknown> {
	const result = await settleCall(fn);
	const last = result.succeeded() || attempt >= policy.maximumAttempts;
	if (last) return result.unwrap();

	await sleep(retryInterval({ policy, attempt }));
	return attemptFrom({ fn, policy, attempt: attempt + 1 });
}

/**
 * How long to wait after the attempt that failed, in ms: the initial interval, times the coefficient
 * once for each failure before, held at the maximum:
 *   "500ms", coefficient 2, maximum "5s": after the 1st → 500 × 2⁰ = 500; the 3rd → 500 × 2² =
 *   2,000; the 5th → 500 × 2⁴ = 8,000, held at 5,000
 */
export function retryInterval({
	policy,
	attempt,
}: {
	/** How to try again. */
	policy: RetryPolicy;
	/** The attempt that failed, from 1. */
	attempt: number;
}): number {
	const grown = msOf(policy.initialInterval) * policy.backoffCoefficient ** (attempt - 1);
	return Math.min(grown, msOf(policy.maximumInterval));
}
