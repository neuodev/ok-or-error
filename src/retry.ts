/**
 * Trying a call again after it fails, waiting longer each time, as its retry policy says
 * (src/policy.ts): what `safe` does when given a function and a policy.
 */
import { computeWait, type RetryPolicy, type RetryShorthand, readPolicy } from "@/policy";
import { type SafePromise, settle, settleCall } from "@/settle";
import { sleep } from "@/time";

/**
 * Calls `fn` until it succeeds or the attempts run out: the first success, or the last failure. The
 * policy is read first, so an invalid one throws before `fn` ever runs (readPolicy).
 *
 *   3 attempts: fails, fails, succeeds → its value, after waits of 500 and 1,000 ms
 *   3 attempts: fails three times      → the third failure, after the same two waits
 *   1 attempt: fails                   → that failure, at once
 */
export function retry(
	fn: () => unknown,
	policy: RetryPolicy | RetryShorthand,
): SafePromise<unknown> {
	const read = readPolicy(policy);
	return settle(makeAttempts({ fn, policy: read, attempt: 1 }));
}

/**
 * Makes attempt number `attempt`, and the ones after it while they fail: its value, or a rejection
 * with the last failure, for `retry` to settle.
 */
async function makeAttempts({
	fn,
	policy,
	attempt,
}: {
	/** What is tried. */
	fn: () => unknown;
	/** How to try again, as readPolicy read it. */
	policy: RetryPolicy;
	/** The attempt to make, from 1. */
	attempt: number;
}): Promise<unknown> {
	const result = await settleCall(fn);
	const last = result.succeeded() || attempt >= policy.maximumAttempts;
	if (last) return result.unwrap();

	await sleep(computeWait({ policy, attempt }));
	return makeAttempts({ fn, policy, attempt: attempt + 1 });
}
