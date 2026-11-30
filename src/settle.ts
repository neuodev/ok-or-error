/**
 * Turning a promise, or a call, into a Result: what `safe` does once it knows it was given no retry
 * policy, and what each of its attempts does when it was.
 */
import { Result, toError } from "@/result";

/** Awaited, a Result, as it never rejects; or unwrapped in one step with `await safe(p).unwrap()`. */
export type SafePromise<T> = Promise<Result<T>> & {
	/** The value, or a rejection with the error, as Result's unwrap. */
	unwrap(message?: string): Promise<T>;
};

/**
 * Whether `value` is a promise, or anything else that awaits like one:
 *   Promise.resolve(1) → true;  { then() {} } → true;  { then: 1 } → false;  null → false
 */
export function isThenable(value: unknown): value is PromiseLike<unknown> {
	return (
		value !== null &&
		(typeof value === "object" || typeof value === "function") &&
		"then" in value &&
		typeof value.then === "function"
	);
}

/**
 * The promise as a SafePromise. Attached rather than subclassing Promise, whose then() would construct
 * the subclass, and made on call, so a result nobody unwraps never becomes an unhandled rejection.
 */
export function settle<T>(promise: PromiseLike<T>): SafePromise<T> {
	const settled = settleToResult(promise);
	return Object.assign(settled, {
		unwrap: (message?: string) => settled.then((result) => result.unwrap(message)),
	});
}

/** Awaits the promise into a Result: its value, or what it rejected with, as an Error. */
async function settleToResult<T>(promise: PromiseLike<T>): Promise<Result<T>> {
	try {
		return Result.ok(await promise);
	} catch (error) {
		return Result.err<T>(toError(error));
	}
}

/**
 * Calls `fn`, here, so a throw before any promise exists is caught too: a Result of what it returns,
 * or a SafePromise when that is a promise.
 *
 *   () => 1                       → Result, 1
 *   () => { throw boom }          → Result, boom, which also awaits like a promise (buildFailure)
 *   async () => 1                 → SafePromise, 1
 */
export function settleCall(fn: () => unknown): Result<unknown> | SafePromise<unknown> {
	try {
		const value = fn();
		if (isThenable(value)) return settle(value);
		return Result.ok(value);
	} catch (error) {
		return buildFailure(toError(error));
	}
}

/**
 * A failed Result that also awaits like a promise. A function that throws before returning has not
 * said whether it would have returned a promise, so this answers both callers: one reading the Result,
 * and one awaiting it or calling `.then`, who gets a plain Result. Its `unwrap` throws at once, which in
 * `await safe(fn).unwrap()` is the same as a rejection.
 */
function buildFailure(error: Error): Result<never> {
	const settled = Promise.resolve(Result.err<never>(error));
	return Object.assign(Result.err<never>(error), {
		// biome-ignore lint/suspicious/noThenProperty: awaiting this is the point, as said above.
		then: settled.then.bind(settled),
		catch: settled.catch.bind(settled),
		finally: settled.finally.bind(settled),
	});
}
