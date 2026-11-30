/**
 * What came of something that may have failed: a Result holds the value or the error, and says
 * which by its methods, as Rust's Result does. Its error is an `Error` unless a `safe` made by
 * `createSafe` says otherwise: `Result<User, HttpError>`. Results come from `safe`, never `new`: the
 * package exports Result as a type only (src/index.ts).
 */

/** How a Result turned out: the value, or the error. */
type Outcome<T, E> = { ok: true; value: T } | { ok: false; error: E };

/**
 * Turns whatever was thrown, or a promise rejected with, into the error a Result holds:
 *   toError: "boom" → Error("boom");  (thrown) => new HttpError(500, { cause: thrown })
 */
export type Convert<E extends Error> = (thrown: unknown) => E;

/** What came of something that may have failed: a value T, or an error E. */
export class Result<T, E extends Error = Error> {
	private constructor(private readonly outcome: Outcome<T, E>) {}

	/** A success with this value. */
	static ok<T, E extends Error = Error>(value: T): Result<T, E> {
		return new Result<T, E>({ ok: true, value });
	}

	/** A failure with this error. */
	static err<T, E extends Error = Error>(error: E): Result<T, E> {
		return new Result<T, E>({ ok: false, error });
	}

	/**
	 * The value, or it throws the error, as Rust's unwrap, or expect when given a message, which wraps
	 * the error as its cause.
	 *
	 *   ok(1).unwrap()              → 1
	 *   err(boom).unwrap()          → throws boom
	 *   err(boom).unwrap("saving")  → throws Error("saving"), its cause boom
	 */
	unwrap(message?: string): T {
		if (this.outcome.ok) return this.outcome.value;
		if (message === undefined) throw this.outcome.error;
		throw new Error(message, { cause: this.outcome.error });
	}

	/** The error; undefined on a success. */
	error(): E | undefined {
		if (this.outcome.ok) return undefined;
		return this.outcome.error;
	}

	/** Whether it failed: a type predicate, so error() is then an E. */
	errored(): this is Errored<T, E> {
		return !this.outcome.ok;
	}

	/** Whether it succeeded: a type predicate, so error() is then undefined. */
	succeeded(): this is Succeeded<T, E> {
		return this.outcome.ok;
	}
}

/** A Result known to have failed. */
export interface Errored<T, E extends Error = Error> extends Result<T, E> {
	error(): E;
}

/** A Result known to have succeeded. */
export interface Succeeded<T, E extends Error = Error> extends Result<T, E> {
	error(): undefined;
}

/**
 * What was thrown, as an Error: how the plain `safe` converts. Anything can be thrown; wrapping
 * non-Errors keeps error().message safe to read, and the original value stays reachable as the cause:
 *   new Error("boom") → itself;  "boom" → Error("boom"), its cause "boom";  42 → Error("42")
 */
export function toError(thrown: unknown): Error {
	if (thrown instanceof Error) return thrown;
	return new Error(String(thrown), { cause: thrown });
}
