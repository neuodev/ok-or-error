import { describe, expect, it } from "vitest";

import { Result, toError } from "@/result";

describe("Result.ok", () => {
	it("holds the value, and says it succeeded", () => {
		const result = Result.ok(42);

		expect(result.succeeded()).toBe(true);
		expect(result.errored()).toBe(false);
		expect(result.error()).toBeUndefined();
		expect(result.unwrap()).toBe(42);
	});

	it("gives the value when unwrapped with a message, as nothing failed", () => {
		expect(Result.ok("saved").unwrap("saving")).toBe("saved");
	});
});

describe("Result.err", () => {
	it("holds the error, and says it failed", () => {
		const boom = new Error("boom");
		const result = Result.err<number>(boom);

		expect(result.errored()).toBe(true);
		expect(result.succeeded()).toBe(false);
		expect(result.error()).toBe(boom);
	});

	it("throws the error itself when unwrapped", () => {
		const boom = new Error("boom");

		expect(() => Result.err(boom).unwrap()).toThrow(boom);
	});

	it("throws the message, its cause the error, when unwrapped with one", () => {
		const boom = new Error("boom");
		expect(() => Result.err(boom).unwrap("saving")).toThrow(
			expect.objectContaining({ message: "saving", cause: boom }),
		);
	});

	it("narrows error() to an Error once errored() is checked", () => {
		const result = Result.err<number>(new Error("boom"));

		if (!result.errored()) throw new Error("expected a failure");
		// Compiles only because errored() narrowed error() to Error.
		const message: string = result.error().message;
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
