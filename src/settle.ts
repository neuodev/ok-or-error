/**
 * Turning a promise, or a call, into a Result: what `safe` does once it knows it was given no retry
 * policy, and what each of its attempts does when it was. What was thrown becomes the Result's error
 * through `convert` (Convert), once: `toError` for the plain `safe`, the caller's for `createSafe`.
 */
import { type Convert, Result } from "@/result";

/** Awaited, a Result, as it never rejects; or unwrapped in one step with `await safe(p).unwrap()`. */
export type SafePromise<T, E extends Error = Error> = Promise<Result<T, E>> & {
	/** The value, or a rejection with the error, as Result's unwrap. */
	unwrap(): Promise<T>;
	/** The value, or a rejection with Error(message), the error its cause, as Result's expect. */
	expect(message: string): Promise<T>;
	/** The value, or `fallback` on a failure, as Result's unwrapOr; it never rejects. */
	unwrapOr<U = T>(fallback: U): Promise<T | U>;
	/**
	 * The value, or what `fn` makes of the error, as Result's unwrapOrElse. `fn` may be async, its
	 * promise awaited (`(error) => readCache(id)`); it rejects only with what `fn` throws.
	 */
	unwrapOrElse<U = T>(fn: (error: E) => U | PromiseLike<U>): Promise<T | U>;
	/** The value, or undefined on a failure, as Result's ok. */
	ok(): Promise<T | undefined>;
	/**
	 * A SafePromise of what `fn` makes of the value, or of the same failure, as Result's map, so
	 * calls chain: `await safe(fetchUser(id)).map((user) => user.name).unwrapOr("guest")`. It
	 * rejects only with what `fn` throws.
	 */
	map<U>(fn: (value: T) => U): SafePromise<U, E>;
	/**
	 * A SafePromise of the Result `fn` gives for the value, as Result's andThen, `fn` free to give a
	 * SafePromise, so async steps chain, each stopping the chain at its failure:
	 *   await safe(fetchUser(id)).andThen((user) => safe(fetchOrders(user.id))).unwrapOr([])
	 * It rejects only with what `fn` throws, or a promise it gives rejects with.
	 */
	andThen<U, F extends Error = E>(
		fn: (value: T) => Result<U, F> | PromiseLike<Result<U, F>>,
	): SafePromise<U, E | F>;
	/**
	 * A SafePromise of the Result `fn` gives for the error, as Result's orElse, `fn` free to give a
	 * SafePromise, as andThen's is:
	 *   await safe(fetchUser(id)).orElse(() => safe(readCachedUser(id))).unwrap()
	 * It rejects only with what `fn` throws, or a promise it gives rejects with.
	 */
	orElse<U = T, F extends Error = E>(
		fn: (error: E) => Result<U, F> | PromiseLike<Result<U, F>>,
	): SafePromise<T | U, F>;
	/** A SafePromise of what `fn` makes of the error, as Result's mapErr; it chains as map does. */
	mapErr<F extends Error>(fn: (error: E) => F): SafePromise<T, F>;
	/** Calls `fn` with the value, on a success only, as Result's inspect; it chains as map does. */
	inspect(fn: (value: T) => void): SafePromise<T, E>;
	/** Calls `fn` with the error, on a failure only, as Result's inspectErr; it chains as map does. */
	inspectErr(fn: (error: E) => void): SafePromise<T, E>;
	/** Whether it succeeded with a value `fn` says yes to, as Result's isOkAnd. */
	isOkAnd(fn: (value: T) => boolean): Promise<boolean>;
	/** Whether it failed with an error `fn` says yes to, as Result's isErrAnd. */
	isErrAnd(fn: (error: E) => boolean): Promise<boolean>;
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

/** The promise as a SafePromise: its value, or what it rejected with, as `convert` makes it. */
export function settle<T, E extends Error>(
	promise: PromiseLike<T>,
	convert: Convert<E>,
): SafePromise<T, E> {
	return buildSafePromise(settleToResult(promise, convert));
}

/**
 * A promise of a Result as a SafePromise, by attaching Result's methods, each awaiting the Result
 * first. Attached rather than subclassing Promise, whose then() would construct the subclass, and
 * made on call, so a result nobody unwraps never becomes an unhandled rejection.
 */
export function buildSafePromise<T, E extends Error>(
	settled: Promise<Result<T, E>>,
): SafePromise<T, E> {
	return Object.assign(settled, {
		unwrap: () => settled.then((result) => result.unwrap()),
		expect: (message: string) => settled.then((result) => result.expect(message)),
		unwrapOr: <U = T>(fallback: U) => settled.then((result) => result.unwrapOr(fallback)),
		unwrapOrElse: <U = T>(fn: (error: E) => U | PromiseLike<U>) =>
			settled.then((result) => result.unwrapOrElse(fn)),
		ok: () => settled.then((result) => result.ok()),
		map: <U>(fn: (value: T) => U) => buildSafePromise(settled.then((result) => result.map(fn))),
		andThen: <U, F extends Error = E>(fn: (value: T) => Result<U, F> | PromiseLike<Result<U, F>>) =>
			buildSafePromise(settled.then<Result<U, E | F>>((result) => chainStep(result, fn))),
		orElse: <U = T, F extends Error = E>(
			fn: (error: E) => Result<U, F> | PromiseLike<Result<U, F>>,
		) => buildSafePromise(settled.then<Result<T | U, F>>((result) => recoverStep(result, fn))),
		mapErr: <F extends Error>(fn: (error: E) => F) =>
			buildSafePromise(settled.then((result) => result.mapErr(fn))),
		inspect: (fn: (value: T) => void) =>
			buildSafePromise(settled.then((result) => result.inspect(fn))),
		inspectErr: (fn: (error: E) => void) =>
			buildSafePromise(settled.then((result) => result.inspectErr(fn))),
		isOkAnd: (fn: (value: T) => boolean) => settled.then((result) => result.isOkAnd(fn)),
		isErrAnd: (fn: (error: E) => boolean) => settled.then((result) => result.isErrAnd(fn)),
	});
}

/**
 * A SafePromise's andThen step, once its Result is settled: the same failure, `fn` never called,
 * or what `fn` gives for the value, a Result or a promise of one, which the then() it runs in
 * awaits:
 *   err(boom), fn         → err(boom)
 *   ok(user),  fn → safe(fetchOrders(user.id))  → that SafePromise, awaited to its Result
 */
function chainStep<T, U, E extends Error, F extends Error>(
	result: Result<T, E>,
	fn: (value: T) => Result<U, F> | PromiseLike<Result<U, F>>,
): Result<U, E | F> | PromiseLike<Result<U, F>> {
	if (result.isErr()) return Result.err<U, E | F>(result.err());
	return fn(result.unwrap());
}

/**
 * A SafePromise's orElse step, once its Result is settled: the same success, `fn` never called, or
 * what `fn` gives for the error, a Result or a promise of one, which the then() it runs in awaits:
 *   ok(user),     fn  → ok(user)
 *   err(offline), fn → safe(readCachedUser(id))  → that SafePromise, awaited to its Result
 */
function recoverStep<T, U, E extends Error, F extends Error>(
	result: Result<T, E>,
	fn: (error: E) => Result<U, F> | PromiseLike<Result<U, F>>,
): Result<T | U, F> | PromiseLike<Result<U, F>> {
	if (result.isErr()) return fn(result.err());
	return Result.ok<T | U, F>(result.unwrap());
}

/** Awaits the promise into a Result: its value, or what it rejected with, as `convert` makes it. */
async function settleToResult<T, E extends Error>(
	promise: PromiseLike<T>,
	convert: Convert<E>,
): Promise<Result<T, E>> {
	try {
		return Result.ok(await promise);
	} catch (error) {
		return Result.err<T, E>(convert(error));
	}
}

/**
 * Calls `fn`, here, so a throw before any promise exists is caught too: a Result of what it returns,
 * or a SafePromise when that is a promise. What it throws or rejects with goes through `convert`.
 *
 *   () => 1                       → Result, 1
 *   () => { throw boom }          → Result, boom, which also awaits like a promise (buildFailure)
 *   async () => 1                 → SafePromise, 1
 */
export function settleCall<E extends Error>(
	fn: () => unknown,
	convert: Convert<E>,
): Result<unknown, E> | SafePromise<unknown, E> {
	try {
		const value = fn();
		if (isThenable(value)) return settle(value, convert);
		return Result.ok(value);
	} catch (error) {
		return buildFailure(convert(error));
	}
}

/**
 * A failed Result that also awaits like a promise. A function that throws before returning has not
 * said whether it would have returned a promise, so this answers both callers: one reading the Result,
 * and one awaiting it or calling `.then`, who gets a plain Result. Its `unwrap` and `expect` throw at
 * once, which in `await safe(fn).unwrap()` is the same as a rejection.
 */
function buildFailure<E extends Error>(error: E): Result<never, E> {
	const settled = Promise.resolve(Result.err<never, E>(error));
	return Object.assign(Result.err<never, E>(error), {
		// biome-ignore lint/suspicious/noThenProperty: awaiting this is the point, as said above.
		then: settled.then.bind(settled),
		catch: settled.catch.bind(settled),
		finally: settled.finally.bind(settled),
	});
}
