/**
 * Failures as values, instead of `try`/`catch`: one function, `safe`, whatever it is given, which says
 * by its type what comes back.
 *
 *   safe(() => JSON.parse(text))  → Result, at once
 *   safe(save(row))               → SafePromise: awaited, a Result
 *   safe(() => save(row))         → SafePromise, also catching a throw before the promise exists
 *   safe(() => save(row), policy) → SafePromise, trying again as the policy says
 *   safe(() => save(row), "5/1m/2/2m") → the same, the policy written as a shorthand
 *
 * Give it the promise when nothing in `save(row)` can throw before the promise exists, as the argument
 * is worked out before `safe` is entered. Give it a function otherwise, or for several statements.
 */
import type { RetryPolicy, RetryShorthand } from "@/policy";
import type { Result } from "@/result";
import { retry } from "@/retry";
import { isThenable, type SafePromise, settle, settleCall } from "@/settle";

/**
 * What `safe` gives for a function returning `R`:
 *
 *   number           → Result<number>
 *   Promise<number>  → SafePromise<number>
 *   any              → Result<any>, as `any` says nothing of a promise (JSON.parse)
 *   never            → Result<never>, as a function that only throws returns no promise
 *   unknown          → Result<unknown> | SafePromise<unknown>, as it may be either: await it
 *   T, a generic     → either as well, as T may be a promise, so `await safe(async () => call())`
 */
export type SafeOf<R> = 0 extends 1 & R
	? Result<R>
	: [R] extends [never]
		? Result<never>
		: unknown extends R
			? Result<R> | SafePromise<R>
			: R extends PromiseLike<infer T>
				? SafePromise<T>
				: Result<R>;

/** Settles a promise: a SafePromise, which never rejects. */
export function safe<T>(promise: PromiseLike<T>): SafePromise<T>;
/** Runs a function: a Result, or a SafePromise when it returns a promise (SafeOf). */
export function safe<R>(fn: () => R): SafeOf<R>;
/**
 * Runs a function, and again after a wait each time it fails, as `policy` says, in full or as a
 * shorthand ("5/1m/2/2m"). Its Result is the first success, or the last failure. Only a function can
 * be tried again, as a promise has already started:
 *
 *   3 attempts: fails, fails, succeeds → its value, after waits of 500 and 1,000 ms
 *   3 attempts: fails three times      → the third failure, after the same two waits
 *   1 attempt: fails                   → that failure, at once
 */
export function safe<T>(
	fn: () => PromiseLike<T>,
	policy: RetryPolicy | RetryShorthand,
): SafePromise<T>;
export function safe(
	input: PromiseLike<unknown> | (() => unknown),
	policy?: RetryPolicy | RetryShorthand,
): unknown {
	/** A promise has already started, so it can only be settled; what is left is a function. */
	if (isThenable(input)) return settle(input);
	if (policy !== undefined) return retry(input, policy);
	return settleCall(input);
}
