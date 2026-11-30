import { DbError, HttpError } from "@test/errors";
import { describe, expect, it, vi } from "vitest";

import { Result, toError } from "@/result";

describe("Result.ok", () => {
	it("holds the value, and says it succeeded", () => {
		const result = Result.ok(42);

		expect(result.isOk()).toBe(true);
		expect(result.isErr()).toBe(false);
		expect(result.err()).toBeUndefined();
		expect(result.ok()).toBe(42);
		expect(result.unwrap()).toBe(42);
	});

	it("narrows ok() to the value once isOk() is checked", () => {
		const result = Result.ok<number>(42);

		if (!result.isOk()) throw new Error("expected a success");
		// Compiles only because isOk() narrowed ok() to number.
		const value: number = result.ok();
		expect(value).toBe(42);
	});

	it("gives undefined from ok() for a value that is undefined, which isOk() tells apart", () => {
		const result = Result.ok(undefined);

		expect(result.ok()).toBeUndefined();
		expect(result.isOk()).toBe(true);
	});

	it("gives the value when expected, as nothing failed", () => {
		expect(Result.ok("saved").expect("saving")).toBe("saved");
	});

	it("gives the value, not the fallback, from unwrapOr", () => {
		expect(Result.ok(1).unwrapOr(0)).toBe(1);
	});

	it("maps the value into a new Result, of the type map's function returns", () => {
		const user = Result.ok({ name: "Ada" });

		// Compiles only because map made a Result<string> of the Result<{ name: string }>.
		const name: Result<string> = user.map((value) => value.name);

		expect(name.unwrap()).toBe("Ada");
	});

	it("keeps the same value through mapErr, never calling its function", () => {
		const toHttp = vi.fn((error: Error) => new HttpError(503, { cause: error }));

		const mapped = Result.ok(1).mapErr(toHttp);

		expect(mapped.unwrap()).toBe(1);
		expect(toHttp).not.toHaveBeenCalled();
	});

	it("calls inspect's function with the value, giving back the same Result", () => {
		const result = Result.ok(42);
		const seen = vi.fn();

		expect(result.inspect(seen)).toBe(result);
		expect(seen).toHaveBeenCalledWith(42);
	});

	it("never calls inspectErr's function on a success", () => {
		const result = Result.ok(42);
		const seen = vi.fn();

		expect(result.inspectErr(seen)).toBe(result);
		expect(seen).not.toHaveBeenCalled();
	});

	it("keeps isOk()'s narrowing through inspect, as it gives back the same Result", () => {
		const result = Result.ok<number>(42);

		if (!result.isOk()) throw new Error("expected a success");
		// Compiles only because inspect gave back the narrowed Result, whose ok() is a number.
		const value: number = result.inspect(() => undefined).ok();
		expect(value).toBe(42);
	});

	it("says whether its value passes isOkAnd's test", () => {
		expect(Result.ok(2).isOkAnd((n) => n > 1)).toBe(true);
		expect(Result.ok(0).isOkAnd((n) => n > 1)).toBe(false);
	});

	it("narrows ok() to the value once isOkAnd() says yes", () => {
		const result = Result.ok<number>(2);

		if (!result.isOkAnd((n) => n > 1)) throw new Error("expected a success over 1");
		// Compiles only because isOkAnd() narrowed ok() to number.
		const value: number = result.ok();
		expect(value).toBe(2);
	});

	it("keeps isOk()'s narrowing when isOkAnd says no", () => {
		const result = Result.ok<number>(0);

		if (!result.isOk()) throw new Error("expected a success");
		if (result.isOkAnd((n) => n > 1)) throw new Error("expected a success of 1 or less");
		// Compiles only because isOkAnd's false left the Ok as it was, not never (OkAnd).
		const value: number = result.ok();
		expect(value).toBe(0);
	});

	it("says no from isErrAnd on a success, never calling its function", () => {
		const test = vi.fn(() => true);

		expect(Result.ok(1).isErrAnd(test)).toBe(false);
		expect(test).not.toHaveBeenCalled();
	});

	it("gives the Result andThen's function gives, a success or a failure", () => {
		const boom = new Error("boom");

		expect(
			Result.ok(2)
				.andThen((n) => Result.ok(n * 2))
				.unwrap(),
		).toBe(4);
		expect(
			Result.ok(2)
				.andThen(() => Result.err(boom))
				.err(),
		).toBe(boom);
	});

	it("types andThen's Result with either step's error", () => {
		const user = Result.ok<number, HttpError>(1);

		const orders = user.andThen(() => Result.err<string[], DbError>(new DbError("orders")));

		// Compiles only because the chain's error is HttpError | DbError, not either alone.
		const error: HttpError | DbError | undefined = orders.err();
		expect(error).toBeInstanceOf(DbError);
	});

	it("keeps the same value through orElse, never calling its function", () => {
		const recover = vi.fn(() => Result.ok(0));

		expect(Result.ok(1).orElse(recover).unwrap()).toBe(1);
		expect(recover).not.toHaveBeenCalled();
	});

	it("lets what map's function throws escape", () => {
		expect(() =>
			Result.ok(1).map(() => {
				throw new Error("boom");
			}),
		).toThrow("boom");
	});

	it("gives the value from unwrapOrElse, never calling its function", () => {
		const fallback = vi.fn(() => 0);

		expect(Result.ok(1).unwrapOrElse(fallback)).toBe(1);
		expect(fallback).not.toHaveBeenCalled();
	});
});

describe("Result.err", () => {
	it("holds the error, and says it failed", () => {
		const boom = new Error("boom");
		const result = Result.err<number>(boom);

		expect(result.isErr()).toBe(true);
		expect(result.isOk()).toBe(false);
		expect(result.err()).toBe(boom);
		expect(result.ok()).toBeUndefined();
	});

	it("keeps the same error through map, never calling its function", () => {
		const boom = new HttpError(404);
		const double = vi.fn((value: number) => value * 2);

		const mapped = Result.err<number, HttpError>(boom).map(double);

		expect(mapped.err()).toBe(boom);
		expect(double).not.toHaveBeenCalled();
	});

	it("keeps the same error through andThen, never calling its function", () => {
		const boom = new HttpError(404);
		const next = vi.fn((value: number) => Result.ok(value * 2));

		const chained = Result.err<number, HttpError>(boom).andThen(next);

		expect(chained.err()).toBe(boom);
		expect(next).not.toHaveBeenCalled();
	});

	it("recovers with the Result orElse's function gives for the error", () => {
		const offline = new Error("offline");
		const seen = vi.fn((error: Error) => Result.ok(`cached, ${error.message}`));

		expect(Result.err<string>(offline).orElse(seen).unwrap()).toBe("cached, offline");
		expect(seen).toHaveBeenCalledWith(offline);
	});

	it("types orElse's Result with the recovery's value and error", () => {
		const offline = Result.err<number>(new Error("offline"));

		const recovered = offline.orElse((error) =>
			Result.err<null, HttpError>(new HttpError(503, { cause: error })),
		);

		// Compiles only because the value is number | null, and the error the recovery's HttpError.
		const value: number | null | undefined = recovered.ok();
		const status: number | undefined = recovered.err()?.status;
		expect(value).toBeUndefined();
		expect(status).toBe(503);
	});

	it("maps the error into a new Result, of the Error type mapErr's function returns", () => {
		const reset = new Error("reset");

		const mapped = Result.err<number>(reset).mapErr(
			(error) => new HttpError(503, { cause: error }),
		);

		if (!mapped.isErr()) throw new Error("expected a failure");
		// Compiles only because mapErr made the error an HttpError.
		const status: number = mapped.err().status;
		expect(status).toBe(503);
		expect(mapped.err().cause).toBe(reset);
	});

	it("lets what mapErr's function throws escape", () => {
		expect(() =>
			Result.err(new Error("boom")).mapErr(() => {
				throw new Error("no mapping");
			}),
		).toThrow("no mapping");
	});

	it("calls inspectErr's function with the error, giving back the same Result", () => {
		const boom = new HttpError(404);
		const result = Result.err<number, HttpError>(boom);
		const seen = vi.fn((error: HttpError) => error.status);

		expect(result.inspectErr(seen)).toBe(result);
		expect(seen).toHaveBeenCalledWith(boom);
	});

	it("never calls inspect's function on a failure", () => {
		const result = Result.err<number>(new Error("boom"));
		const seen = vi.fn();

		expect(result.inspect(seen)).toBe(result);
		expect(seen).not.toHaveBeenCalled();
	});

	it("lets what inspect's function throws escape", () => {
		expect(() =>
			Result.ok(1).inspect(() => {
				throw new Error("no log");
			}),
		).toThrow("no log");
	});

	it("says whether its error passes isErrAnd's test, given as the error's own type", () => {
		const missing = Result.err<number, HttpError>(new HttpError(404));
		const broken = Result.err<number, HttpError>(new HttpError(500));

		// Compiles only because the test is given an HttpError, whose status an Error lacks.
		expect(missing.isErrAnd((error) => error.status === 404)).toBe(true);
		expect(broken.isErrAnd((error) => error.status === 404)).toBe(false);
	});

	it("narrows err() to the error once isErrAnd() says yes", () => {
		const missing = Result.err<number, HttpError>(new HttpError(404));

		if (!missing.isErrAnd((error) => error.status === 404)) throw new Error("expected a 404");
		// Compiles only because isErrAnd() narrowed err() to HttpError.
		const status: number = missing.err().status;
		expect(status).toBe(404);
	});

	it("keeps isErr()'s narrowing when isErrAnd says no", () => {
		const broken = Result.err<number, HttpError>(new HttpError(500));

		if (!broken.isErr()) throw new Error("expected a failure");
		if (broken.isErrAnd((error) => error.status === 404)) throw new Error("expected no 404");
		// Compiles only because isErrAnd's false left the Err as it was, not never (ErrAnd).
		const status: number = broken.err().status;
		expect(status).toBe(500);
	});

	it("says no from isOkAnd on a failure, never calling its function", () => {
		const test = vi.fn(() => true);

		expect(Result.err(new Error("boom")).isOkAnd(test)).toBe(false);
		expect(test).not.toHaveBeenCalled();
	});

	it("gives the fallback from unwrapOr, never throwing", () => {
		expect(Result.err<number>(new Error("boom")).unwrapOr(0)).toBe(0);
	});

	it("takes a fallback of another type than the value, and says so by its type", () => {
		const fallen: number | null = Result.err<number>(new Error("boom")).unwrapOr(null);

		expect(fallen).toBeNull();
	});

	it("gives what unwrapOrElse's function makes of the error, typed as the error", () => {
		const missing = Result.err<string, HttpError>(new HttpError(404));

		// Compiles only because the function is given an HttpError, not an Error.
		const fallen: string | null = missing.unwrapOrElse((error) =>
			error.status === 404 ? "guest" : null,
		);

		expect(fallen).toBe("guest");
	});

	it("lets what unwrapOrElse's function throws escape", () => {
		const failed = Result.err<number>(new Error("boom"));

		expect(() =>
			failed.unwrapOrElse(() => {
				throw new Error("no fallback");
			}),
		).toThrow("no fallback");
	});

	it("throws the error itself when unwrapped", () => {
		const boom = new Error("boom");

		expect(() => Result.err(boom).unwrap()).toThrow(boom);
	});

	it("throws the message, its cause the error, when expected", () => {
		const boom = new Error("boom");
		expect(() => Result.err(boom).expect("saving")).toThrow(
			expect.objectContaining({ message: "saving", cause: boom }),
		);
	});

	it("narrows err() to an Error once isErr() is checked", () => {
		const result = Result.err<number>(new Error("boom"));

		if (!result.isErr()) throw new Error("expected a failure");
		// Compiles only because isErr() narrowed err() to Error.
		const message: string = result.err().message;
		expect(message).toBe("boom");
	});
});

describe("toError", () => {
	it("keeps an Error as it is", () => {
		const boom = new TypeError("boom");

		expect(toError(boom)).toBe(boom);
	});

	it("wraps anything else, keeping it as the cause", () => {
		const fromString = toError("boom");
		const fromNumber = toError(42);
		const fromObject = toError({ code: "E_BUSY" });

		expect(fromString).toMatchObject({ message: "boom", cause: "boom" });
		expect(fromNumber).toMatchObject({ message: "42", cause: 42 });
		expect(fromObject).toMatchObject({ message: "[object Object]", cause: { code: "E_BUSY" } });
	});
});
