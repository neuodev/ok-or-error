/**
 * What came of something that may have failed: a Result holds the value or the error, and says
 * which by its methods, as Rust's Result does. Results come from `safe`, never `new`: the package
 * exports Result as a type only (src/index.ts).
 */

/** How a Result turned out: the value, or the error. */
type Outcome<T> = { ok: true; value: T } | { ok: false; error: Error };

/** What came of something that may have failed. */
export class Result<T> {
	private constructor(private readonly outcome: Outcome<T>) {}

	/** A success with this value. */
	static ok<T>(value: T): Result<T> {
		return new Result<T>({ ok: true, value });
	}

	/** A failure with this error. */
	static err<T>(error: Error): Result<T> {
		return new Result<T>({ ok: false, error });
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
	error(): Error | undefined {
		if (this.outcome.ok) return undefined;
		return this.outcome.error;
	}

	/** Whether it failed: a type predicate, so error() is then an Error. */
	errored(): this is Errored<T> {
		return !this.outcome.ok;
	}

	/** Whether it succeeded: a type predicate, so error() is then undefined. */
	succeeded(): this is Succeeded<T> {
		return this.outcome.ok;
	}
}

/** A Result known to have failed. */
export interface Errored<T> extends Result<T> {
	error(): Error;
}

/** A Result known to have succeeded. */
export interface Succeeded<T> extends Result<T> {
	error(): undefined;
}

/**
 * What was thrown, as an Error. Anything can be thrown; wrapping non-Errors keeps error().message
 * safe to read, and the original value stays reachable as the cause:
 *   new Error("boom") → itself;  "boom" → Error("boom"), its cause "boom";  42 → Error("42")
 */
export function toError(thrown: unknown): Error {
	if (thrown instanceof Error) return thrown;
	return new Error(String(thrown), { cause: thrown });
}
