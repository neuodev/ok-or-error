/**
 * What came of something that may have failed: a Result holds the value or the error, and says
 * which by its methods, named as Rust's Result names them, in camelCase (`is_err` → `isErr`). Its
 * error is an `Error` unless a `safe` made by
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
	 * The value, or it throws the error:
	 *   ok(1).unwrap()      → 1
	 *   err(boom).unwrap()  → throws boom
	 */
	unwrap(): T {
		if (this.outcome.ok) return this.outcome.value;
		throw this.outcome.error;
	}

	/**
	 * The value, or it throws an Error with this message, the error as its cause, so the throw says
	 * what was being done when it failed:
	 *   ok(1).expect("saving")      → 1
	 *   err(boom).expect("saving")  → throws Error("saving"), its cause boom
	 */
	expect(message: string): T {
		if (this.outcome.ok) return this.outcome.value;
		throw new Error(message, { cause: this.outcome.error });
	}

	/**
	 * The value, or `fallback` on a failure, never throwing. The fallback may be of another type
	 * than the value, which TypeScript, unlike Rust, can say: a `Result<User>` with a `null`
	 * fallback gives a `User | null`.
	 *   ok(1).unwrapOr(0)          → 1
	 *   err(boom).unwrapOr(0)      → 0
	 *   err(boom).unwrapOr(null)   → null
	 */
	unwrapOr<U = T>(fallback: U): T | U {
		if (this.outcome.ok) return this.outcome.value;
		return fallback;
	}

	/**
	 * The value, or what `fn` makes of the error on a failure: unwrapOr, its fallback worked out
	 * from the error, and only when there is one. `fn` is never called on a success, and what it
	 * throws escapes, as a panic in Rust's closure would:
	 *   ok(1).unwrapOrElse(() => 0)                    → 1, fn never called
	 *   err(new HttpError(404)).unwrapOrElse(
	 *     (error) => (error.status === 404 ? guest : null))  → guest
	 */
	unwrapOrElse<U = T>(fn: (error: E) => U): T | U {
		if (this.outcome.ok) return this.outcome.value;
		return fn(this.outcome.error);
	}

	/**
	 * A Result of what `fn` makes of the value, or the same failure, `fn` never called. What `fn`
	 * throws escapes, as a panic in Rust's closure would: to catch it, `safe` the call inside.
	 *   ok(2).map((n) => n * 2)          → ok(4)
	 *   err(boom).map((n) => n * 2)      → err(boom), fn never called
	 *   ok(user).map((u) => u.name)      → Result<User> → Result<string>
	 */
	map<U>(fn: (value: T) => U): Result<U, E> {
		if (!this.outcome.ok) return Result.err(this.outcome.error);
		return Result.ok(fn(this.outcome.value));
	}

	/**
	 * The Result `fn` gives for the value, or the same failure, `fn` never called: a next step that
	 * can fail too, so a chain stops at its first failure. Unlike Rust's, the step's error may be of
	 * another type, the chain's then either: `Result<User, HttpError>` and a step failing with a
	 * DbError give `Result<Order[], HttpError | DbError>`. What `fn` throws escapes:
	 *   ok(user).andThen((u) => safe(() => parse(u.bio)))   → parse's Result
	 *   ok(user).andThen(() => err(boom))                    → err(boom)
	 *   err(boom).andThen((u) => ok(u.name))                 → err(boom), fn never called
	 */
	andThen<U, F extends Error = E>(fn: (value: T) => Result<U, F>): Result<U, E | F> {
		if (!this.outcome.ok) return Result.err<U, E | F>(this.outcome.error);
		return fn(this.outcome.value);
	}

	/**
	 * The Result `fn` gives for the error, or the same success, `fn` never called: a way to recover
	 * that can fail too, as andThen is for the value. Unlike Rust's, the recovered value may be of
	 * another type, the Result's then either: `Result<User>` recovered with a `Result<null>` gives
	 * `Result<User | null>`. Its error is the recovery's: what failed before is handled. What `fn`
	 * throws escapes:
	 *   err(offline).orElse(() => safe(() => readCache(id)))  → readCache's Result
	 *   err(offline).orElse((e) => err(new HttpError(503, { cause: e })))  → err(HttpError 503)
	 *   ok(user).orElse(() => ok(guest))                        → ok(user), fn never called
	 */
	orElse<U = T, F extends Error = E>(fn: (error: E) => Result<U, F>): Result<T | U, F> {
		if (this.outcome.ok) return Result.ok<T | U, F>(this.outcome.value);
		return fn(this.outcome.error);
	}

	/**
	 * A Result of what `fn` makes of the error, or the same success, `fn` never called. Unlike Rust's,
	 * the new error must be an Error too, as every Result's is. What `fn` throws escapes:
	 *   err(reset).mapErr((e) => new HttpError(503, { cause: e }))  → err(HttpError 503)
	 *   ok(1).mapErr((e) => new HttpError(503))                     → ok(1), fn never called
	 */
	mapErr<F extends Error>(fn: (error: E) => F): Result<T, F> {
		if (this.outcome.ok) return Result.ok(this.outcome.value);
		return Result.err(fn(this.outcome.error));
	}

	/**
	 * Calls `fn` with the value, on a success only, and gives back this same Result, to log or count
	 * a step without unwrapping it. What `fn` returns is ignored, a promise not awaited, and what
	 * it throws escapes:
	 *   ok(user).inspect((u) => console.log(u.name))   → logs "Ada", gives ok(user)
	 *   err(boom).inspect((u) => console.log(u.name))  → err(boom), fn never called
	 */
	inspect(fn: (value: T) => void): this {
		if (this.outcome.ok) fn(this.outcome.value);
		return this;
	}

	/**
	 * Calls `fn` with the error, on a failure only, and gives back this same Result, as inspect does
	 * for the value:
	 *   err(boom).inspectErr((e) => console.error(e.message))  → logs "boom", gives err(boom)
	 *   ok(1).inspectErr((e) => console.error(e.message))      → ok(1), fn never called
	 */
	inspectErr(fn: (error: E) => void): this {
		if (!this.outcome.ok) fn(this.outcome.error);
		return this;
	}

	/**
	 * The value; undefined on a failure, as Rust's ok gives None. A success whose value is itself
	 * undefined gives undefined too, so isOk() is what tells them apart:
	 *   ok(1).ok()          → 1
	 *   err(boom).ok()      → undefined
	 *   ok(undefined).ok()  → undefined
	 */
	ok(): T | undefined {
		if (this.outcome.ok) return this.outcome.value;
		return undefined;
	}

	/** The error; undefined on a success. */
	err(): E | undefined {
		if (this.outcome.ok) return undefined;
		return this.outcome.error;
	}

	/**
	 * Whether it succeeded with a value `fn` says yes to; `fn` is never called on a failure. A type
	 * predicate, so ok() is then a T, narrowing to OkAnd rather than Ok, for its false to leave a
	 * Result already known to be Ok as it is (OkAnd):
	 *   ok(2).isOkAnd((n) => n > 1)      → true, ok() then a number
	 *   ok(0).isOkAnd((n) => n > 1)      → false
	 *   err(boom).isOkAnd((n) => n > 1)  → false, fn never called
	 */
	isOkAnd(fn: (value: T) => boolean): this is OkAnd<T, E> {
		if (!this.outcome.ok) return false;
		return fn(this.outcome.value);
	}

	/**
	 * Whether it failed with an error `fn` says yes to; `fn` is never called on a success. A type
	 * predicate, so err() is then an E, narrowing to ErrAnd as isOkAnd does to OkAnd:
	 *   err(new HttpError(404)).isErrAnd((e) => e.status === 404)  → true, err() then an HttpError
	 *   err(new HttpError(500)).isErrAnd((e) => e.status === 404)  → false
	 *   ok(user).isErrAnd((e) => e.status === 404)                 → false, fn never called
	 */
	isErrAnd(fn: (error: E) => boolean): this is ErrAnd<T, E> {
		if (this.outcome.ok) return false;
		return fn(this.outcome.error);
	}

	/** Whether it failed: a type predicate, so err() is then an E, and ok() undefined. */
	isErr(): this is Err<T, E> {
		return !this.outcome.ok;
	}

	/** Whether it succeeded: a type predicate, so ok() is then a T, and err() undefined. */
	isOk(): this is Ok<T, E> {
		return this.outcome.ok;
	}
}

/** A Result known to have failed, as Rust's Err. */
export interface Err<T, E extends Error = Error> extends Result<T, E> {
	ok(): undefined;
	err(): E;
}

/** A Result known to have succeeded, as Rust's Ok. */
export interface Ok<T, E extends Error = Error> extends Result<T, E> {
	ok(): T;
	err(): undefined;
}

/**
 * The mark OkAnd and ErrAnd carry, in types only: no Result holds it when the code runs. A symbol, so
 * no code can read it as a field.
 */
declare const tested: unique symbol;

/**
 * A Result known to have succeeded with a value isOkAnd's test said yes to: an Ok, ok() a T. It
 * carries a mark a plain Ok lacks, as TypeScript narrows a predicate's false by dropping whatever is
 * already of its type: were isOkAnd's type Ok, its false would turn an Ok, known from isOk(), into
 * never; an Ok is no OkAnd, so it stays an Ok.
 *   if (!result.isOk()) return;  if (result.isOkAnd((n) => n > 1)) return;  result.ok() → a T
 */
export interface OkAnd<T, E extends Error = Error> extends Ok<T, E> {
	readonly [tested]: true;
}

/** A Result known to have failed with an error isErrAnd's test said yes to, marked as OkAnd is. */
export interface ErrAnd<T, E extends Error = Error> extends Err<T, E> {
	readonly [tested]: true;
}

/**
 * What was thrown, as an Error: how the plain `safe` converts. Anything can be thrown; wrapping
 * non-Errors keeps err().message safe to read, and the original value stays reachable as the cause:
 *   new Error("boom") → itself;  "boom" → Error("boom"), its cause "boom";  42 → Error("42")
 */
export function toError(thrown: unknown): Error {
	if (thrown instanceof Error) return thrown;
	return new Error(String(thrown), { cause: thrown });
}
