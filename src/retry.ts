/**
 * Trying a call again after it fails, waiting longer each time, as its retry policy says
 * (src/policy.ts): what `safe` does when given a function and a policy.
 */
import { computeWait, type RetryPolicy, type RetryPolicyShorthand, readPolicy } from "@/policy";
import type { Convert, Result } from "@/result";
import { buildSafePromise, type SafePromise, settleCall } from "@/settle";
import { sleep } from "@/time";

/**
 * Calls `fn` until it succeeds or the attempts run out: the first success, or the last failure, as
 * `convert` made it, once. The policy is read first, so an invalid one throws before `fn` ever runs
 * (readPolicy).
 *
 *   3 attempts: fails, fails, succeeds → its value, after waits of 500 and 1,000 ms
 *   3 attempts: fails three times      → the third failure, after the same two waits
 *   1 attempt: fails                   → that failure, at once
 */
export function retry<E extends Error>(
	fn: () => unknown,
	policy: RetryPolicy | RetryPolicyShorthand,
	convert: Convert<E>,
): SafePromise<unknown, E> {
	const read = readPolicy(policy);
	return buildSafePromise(makeAttempts({ fn, policy: read, convert, attempt: 1 }));
}

/**
 * Makes attempt number `attempt`, and the ones after it while they fail: the first success, or the
 * last failure. A Result rather than a value, so a failure is not thrown and converted a second time.
 */
async function makeAttempts<E extends Error>({
	fn,
	policy,
	convert,
	attempt,
}: {
	/** What is tried. */
	fn: () => unknown;
	/** How to try again, as readPolicy read it. */
	policy: RetryPolicy;
	/** Turns what each attempt threw into its error. */
	convert: Convert<E>;
	/** The attempt to make, from 1. */
	attempt: number;
}): Promise<Result<unknown, E>> {
	const result = await settleCall(fn, convert);
	const last = result.isOk() || attempt >= policy.maximumAttempts;
	if (last) return result;

	await sleep(computeWait({ policy, attempt }));
	return makeAttempts({ fn, policy, convert, attempt: attempt + 1 });
}
