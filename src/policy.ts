/**
 * How `safe` tries a call again: a retry policy, written in full or as a shorthand, read before the
 * first attempt, and the wait it gives after each failure.
 */
import { readNumber } from "@/number";
import { type Duration, type DurationText, readDuration, toMs } from "@/time";

/**
 * How to try again: how many attempts in all, and how long to wait after each failure, the first wait
 * growing by the coefficient each time, up to the maximum, as Temporal's retry policy does:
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
 * A retry policy in one string: maximum attempts / initial interval / backoff coefficient / maximum
 * interval, the attempts followed by "x", as in "3 times", and each interval with its unit:
 *   "5x/1m/2/2m" → 5 attempts; waits 1 min after the 1st failure, then 1 × 2 = 2 min, then 2 × 2 =
 *     4, held at 2, so 2 min after each of the 2nd to 4th
 *   "3x/500ms/2/5s" → the same as { maximumAttempts: 3, initialInterval: "500ms", … }
 */
export type RetryPolicyShorthand =
	`${number}${typeof ATTEMPTS_SUFFIX}/${DurationText}/${number}/${DurationText}`;

/** What separates a shorthand's parts: "5x/1m/2/2m". */
const SHORTHAND_SEPARATOR = "/";

/** The parts a shorthand has: attempts, initial interval, coefficient, maximum interval. */
const SHORTHAND_PARTS = 4;

/** What follows a shorthand's maximum attempts, as in "3 times": "3x". */
const ATTEMPTS_SUFFIX = "x";

/**
 * The policy, its intervals in milliseconds, read before the first attempt. One its type rules out,
 * which only untyped code can pass, throws at once: it is a mistake in the caller, not a failure of
 * the call, so it never runs the call nor becomes its Result:
 *   "5x/1m/2/2m" → { maximumAttempts: 5, initialInterval: 60,000, backoffCoefficient: 2,
 *     maximumInterval: 120,000 }
 *   { …, initialInterval: "soon" } → throws Error('Not a duration: "soon"')
 *   "5x/1m/2"                      → throws Error('Not a retry policy: "5x/1m/2"')
 */
export function readPolicy(policy: RetryPolicy | RetryPolicyShorthand): RetryPolicy {
	const full = typeof policy === "string" ? readShorthand(policy) : policy;
	return {
		maximumAttempts: full.maximumAttempts,
		initialInterval: toMs(full.initialInterval),
		backoffCoefficient: full.backoffCoefficient,
		maximumInterval: toMs(full.maximumInterval),
	};
}

/**
 * A shorthand as a full policy, its intervals in milliseconds:
 *   "5x/1m/2/2m" → "5x", "1m", "2", "2m" → { 5, 60,000, 2, 120,000 }
 *   "5x/1m/2" → three parts → throws;  "5/1m/2/2m" → "5" has no "x" → throws
 */
function readShorthand(text: string): RetryPolicy {
	const parts = text.split(SHORTHAND_SEPARATOR);
	if (parts.length !== SHORTHAND_PARTS) throw new Error(`Not a retry policy: "${text}"`);
	const [attempts, initial, coefficient, maximum] = parts;

	/** Each part read as what it is; null for one that is not. */
	const maximumAttempts = readAttempts(attempts);
	const initialInterval = readDuration(initial);
	const backoffCoefficient = readNumber(coefficient);
	const maximumInterval = readDuration(maximum);

	const valid =
		maximumAttempts !== null &&
		initialInterval !== null &&
		backoffCoefficient !== null &&
		maximumInterval !== null;
	if (!valid) throw new Error(`Not a retry policy: "${text}"`);
	return { maximumAttempts, initialInterval, backoffCoefficient, maximumInterval };
}

/**
 * A shorthand's maximum attempts, the number before its "x", or null when it is not one:
 *   "3x" → 3;  "3" → no "x" → null;  "x" → no number → null;  "threex" → "three" is no number → null
 */
function readAttempts(text: string): number | null {
	if (!text.endsWith(ATTEMPTS_SUFFIX)) return null;
	return readNumber(text.slice(0, -ATTEMPTS_SUFFIX.length));
}

/**
 * How long to wait after the attempt that failed, in ms: the initial interval, times the coefficient
 * once for each failure before, held at the maximum:
 *   "500ms", coefficient 2, maximum "5s": after the 1st → 500 × 2⁰ = 500; the 3rd → 500 × 2² =
 *   2,000; the 5th → 500 × 2⁴ = 8,000, held at 5,000
 */
export function computeWait({
	policy,
	attempt,
}: {
	/** How to try again. */
	policy: RetryPolicy;
	/** The attempt that failed, from 1. */
	attempt: number;
}): number {
	const grown = toMs(policy.initialInterval) * policy.backoffCoefficient ** (attempt - 1);
	return Math.min(grown, toMs(policy.maximumInterval));
}
