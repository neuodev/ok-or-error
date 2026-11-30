/**
 * Failures as values, instead of `try`/`catch`: one function, `safe`, whatever it is given, which says
 * by its type what comes back.
 *
 *   safe(() => JSON.parse(text))  → Result, at once
 *   safe(save(row))               → SafePromise: awaited, a Result
 *   safe(() => save(row))         → SafePromise, also catching a throw before the promise exists
 *   safe(() => save(row), policy) → SafePromise, trying again as the policy says
 *   safe(() => save(row), "5x/1m/2/2m") → the same, the policy written as a shorthand
 *
 * Give it the promise when nothing in `save(row)` can throw before the promise exists, as the argument
 * is worked out before `safe` is entered. Give it a function otherwise, or for several statements.
 *
 * Its errors are Errors. `createSafe` makes a `safe` whose errors are of a type of your own, one per
 * kind of failure (HttpError, DbError…), from a function turning what was thrown into one.
 */
import type { RetryPolicy, RetryPolicyShorthand } from "@/policy";
import { type Convert, type Result, toError } from "@/result";
import { retry } from "@/retry";
import { isThenable, type SafePromise, settle, settleCall } from "@/settle";

/**
 * What `safe` gives for a function returning `R`, its errors E:
 *
 *   number           → Result<number>
 *   Promise<number>  → SafePromise<number>
 *   any              → Result<any>, as `any` says nothing of a promise (JSON.parse)
 *   never            → Result<never>, as a function that only throws returns no promise
 *   unknown          → Result<unknown> | SafePromise<unknown>, as it may be either: await it
 *   T, a generic     → either as well, as T may be a promise, so `await safe(async () => call())`
 */
export type SafeOf<R, E extends Error = Error> = 0 extends 1 & R
	? Result<R, E>
	: [R] extends [never]
		? Result<never, E>
		: unknown extends R
			? Result<R, E> | SafePromise<R, E>
			: R extends PromiseLike<infer T>
				? SafePromise<T, E>
				: Result<R, E>;

/** A `safe` whose failures are E: the plain `safe` is a Safe<Error>, createSafe makes others. */
export type Safe<E extends Error> = {
	/** Settles a promise: a SafePromise, which never rejects. */
	<T>(promise: PromiseLike<T>): SafePromise<T, E>;
	/** Runs a function: a Result, or a SafePromise when it returns a promise (SafeOf). */
	<R>(fn: () => R): SafeOf<R, E>;
	/**
	 * Runs a function, and again after a wait each time it fails, as `policy` says, in full or as a
	 * shorthand ("5x/1m/2/2m"). Its Result is the first success, or the last failure. Only a function
	 * can be tried again, as a promise has already started:
	 *
	 *   3 attempts: fails, fails, succeeds → its value, after waits of 500 and 1,000 ms
	 *   3 attempts: fails three times      → the third failure, after the same two waits
	 *   1 attempt: fails                   → that failure, at once
	 */
	<T>(fn: () => PromiseLike<T>, policy: RetryPolicy | RetryPolicyShorthand): SafePromise<T, E>;
};

/**
 * A `safe` whose errors are E: `convert` turns whatever a call threw, or a promise rejected with, into
 * one, once per failure. It is given anything, an E already included, and must not throw itself: what
 * it throws escapes `safe`.
 *
 *   class HttpError extends Error { constructor(readonly status: number, options?: ErrorOptions) … }
 *   const safeHttp = createSafe((thrown) =>
 *     thrown instanceof HttpError ? thrown : new HttpError(500, { cause: thrown }),
 *   );
 *   const user = await safeHttp(fetchUser(id));   → Result<User, HttpError>
 *   if (user.errored()) user.error().status;      → 404, 500…
 */
export function createSafe<E extends Error>(convert: Convert<E>): Safe<E> {
	function safe<T>(promise: PromiseLike<T>): SafePromise<T, E>;
	function safe<R>(fn: () => R): SafeOf<R, E>;
	function safe<T>(
		fn: () => PromiseLike<T>,
		policy: RetryPolicy | RetryPolicyShorthand,
	): SafePromise<T, E>;
	function safe(
		input: PromiseLike<unknown> | (() => unknown),
		policy?: RetryPolicy | RetryPolicyShorthand,
	): unknown {
		/** A promise has already started, so it can only be settled; what is left is a function. */
		if (isThenable(input)) return settle(input, convert);
		if (policy !== undefined) return retry(input, policy, convert);
		return settleCall(input, convert);
	}
	return safe;
}

/** Failures as values, its errors Errors: anything thrown that is not one is wrapped (toError). */
export const safe: Safe<Error> = createSafe(toError);
