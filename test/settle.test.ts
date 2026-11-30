import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { describe, expect, it } from "vitest";

import type { Result } from "@/result";
import { isThenable, type SafePromise, settle, settleCall } from "@/settle";

describe("isThenable", () => {
	it("knows a promise, and anything else with a then() to call", () => {
		// biome-ignore lint/suspicious/noThenProperty: a thenable that is not a Promise is what this tests.
		const object = { then: () => undefined };
		// biome-ignore lint/suspicious/noThenProperty: a function can be a thenable too.
		const fn = Object.assign(() => undefined, { then: () => undefined });

		expect([Promise.resolve(1), object, fn].map(isThenable)).toEqual([true, true, true]);
	});

	it("rejects what has no then() to call", () => {
		// biome-ignore lint/suspicious/noThenProperty: a then that is not a function is what this tests.
		const notCallable = { then: 1 };

		expect([null, undefined, 1, "then", {}, () => 1, notCallable].map(isThenable)).toEqual([
			false,
			false,
			false,
			false,
			false,
			false,
			false,
		]);
	});
});

describe("settle", () => {
	it("resolves to a success with what the promise resolved to", async () => {
		const result = await settle(Promise.resolve(1));

		expect(result.unwrap()).toBe(1);
	});

	it("resolves to a failure with what the promise rejected with, never rejecting", async () => {
		const result = await settle(Promise.reject(new Error("no")));

		expect(result.error()?.message).toBe("no");
	});

	it("turns a rejection with a non-Error into an Error, keeping it as the cause", async () => {
		const result = await settle(Promise.reject("a string"));

		expect(result.error()).toMatchObject({ message: "a string", cause: "a string" });
	});

	it("unwraps in one step: the value, or a rejection with the error or the message", async () => {
		await expect(settle(Promise.resolve(1)).unwrap()).resolves.toBe(1);
		await expect(settle(Promise.reject(new Error("no"))).unwrap()).rejects.toThrow("no");
		await expect(settle(Promise.reject(new Error("no"))).unwrap("saving")).rejects.toThrow(
			"saving",
		);
	});

	it("settles Node's own promises, keeping the Error Node gave", async () => {
		const slept = await settle(wait(10, "slept"));
		const read = await settle(readFile("/maybe-error/no/such/file"));

		expect(slept.unwrap()).toBe("slept");
		expect(read.error()).toMatchObject({ code: "ENOENT" });
	});

	it("settles a thenable that is not a Promise", async () => {
		// biome-ignore lint/suspicious/noThenProperty: a thenable that is not a Promise is what this tests.
		const thenable: PromiseLike<number> = { then: (done) => Promise.resolve(1).then(done) };

		expect((await settle(thenable)).unwrap()).toBe(1);
	});
});

describe("settleCall", () => {
	/** A call typed to return a promise, which throws while working out what to return. */
	function throwsFirst(): Promise<number> {
		throw new Error("now");
	}

	it("gives a Result at once for a value", () => {
		const result = settleCall(() => 42);

		expect("then" in result).toBe(false);
		expect(result.unwrap()).toBe(42);
	});

	it("gives a SafePromise for a promise", async () => {
		const result = settleCall(async () => "done");

		expect(result).toBeInstanceOf(Promise);
		expect((await result).unwrap()).toBe("done");
	});

	/** The Result settleCall gave at once; fails the test when it gave a SafePromise instead. */
	function readNow(settled: Result<unknown> | SafePromise<unknown>): Result<unknown> {
		if (settled instanceof Promise) throw new Error("expected a Result at once");
		return settled;
	}

	it("gives a failed Result for a throw, readable at once", () => {
		const result = readNow(settleCall(throwsFirst));

		expect(result.errored()).toBe(true);
		expect(result.error()?.message).toBe("now");
	});

	it("turns a thrown non-Error into an Error, keeping it as the cause", () => {
		const result = readNow(
			settleCall(() => {
				throw "a string";
			}),
		);

		expect(result.error()).toMatchObject({ message: "a string", cause: "a string" });
	});

	it("gives a plain Result for a throw when awaited, as a promise would", async () => {
		const result = await settleCall(throwsFirst);

		expect(result.error()?.message).toBe("now");
		expect("then" in result).toBe(false);
	});
});
