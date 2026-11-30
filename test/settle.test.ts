import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { DbError, HttpError, toHttpError } from "@test/errors";
import { describe, expect, it, vi } from "vitest";
import { Result, toError } from "@/result";
import { buildSafePromise, isThenable, type SafePromise, settle, settleCall } from "@/settle";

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
		const result = await settle(Promise.resolve(1), toError);

		expect(result.unwrap()).toBe(1);
	});

	it("resolves to a failure with what the promise rejected with, never rejecting", async () => {
		const result = await settle(Promise.reject(new Error("no")), toError);

		expect(result.err()?.message).toBe("no");
	});

	it("turns a rejection with a non-Error into an Error, keeping it as the cause", async () => {
		const result = await settle(Promise.reject("a string"), toError);

		expect(result.err()).toMatchObject({ message: "a string", cause: "a string" });
	});

	it("converts the rejection with the converter given, once", async () => {
		const reset = new Error("reset");
		const convert = vi.fn(toHttpError);

		const result = await settle(Promise.reject(reset), convert);

		expect(result.err()).toBeInstanceOf(HttpError);
		expect(result.err()).toMatchObject({ status: 500, cause: reset });
		expect(convert).toHaveBeenCalledOnce();
	});

	it("unwraps in one step: the value, or a rejection with the error or the message", async () => {
		await expect(settle(Promise.resolve(1), toError).unwrap()).resolves.toBe(1);
		await expect(settle(Promise.reject(new Error("no")), toError).unwrap()).rejects.toThrow("no");
		await expect(settle(Promise.reject(new Error("no")), toError).expect("saving")).rejects.toThrow(
			"saving",
		);
	});

	it("settles Node's own promises, keeping the Error Node gave", async () => {
		const slept = await settle(wait(10, "slept"), toError);
		const read = await settle(readFile("/ok-or-error/no/such/file"), toError);

		expect(slept.unwrap()).toBe("slept");
		expect(read.err()).toMatchObject({ code: "ENOENT" });
	});

	it("settles a thenable that is not a Promise", async () => {
		// biome-ignore lint/suspicious/noThenProperty: a thenable that is not a Promise is what this tests.
		const thenable: PromiseLike<number> = { then: (done) => Promise.resolve(1).then(done) };

		expect((await settle(thenable, toError)).unwrap()).toBe(1);
	});
});

describe("buildSafePromise", () => {
	it("makes a promise of a Result unwrap in one step, keeping it the same promise", async () => {
		const settled = Promise.resolve(toResult(settleCall(() => 1, toError)));

		const safePromise = buildSafePromise(settled);

		expect(safePromise).toBe(settled);
		await expect(safePromise.unwrap()).resolves.toBe(1);
		await expect(safePromise.expect("counting")).resolves.toBe(1);
		await expect(safePromise.ok()).resolves.toBe(1);
		await expect(safePromise.unwrapOr(0)).resolves.toBe(1);
		await expect(safePromise.unwrapOrElse(() => 0)).resolves.toBe(1);
	});

	it("awaits what unwrapOrElse's function makes of the error, when it is async", async () => {
		const settled = settle<string, Error>(Promise.reject(new Error("offline")), toError);

		// Compiles only because the fallback's promise is awaited: a string, not a Promise<string>.
		const fallen: string = await settled.unwrapOrElse(async (error) => `cached, ${error.message}`);

		expect(fallen).toBe("cached, offline");
	});

	it("maps in one step, into a SafePromise whose methods chain", async () => {
		const user = settle(Promise.resolve({ name: "Ada" }), toError);

		const name = user.map((value) => value.name);

		await expect(name.unwrap()).resolves.toBe("Ada");
		expect((await name).unwrap()).toBe("Ada");
	});

	it("keeps the same failure through map, never calling its function", async () => {
		const offline = new Error("offline");
		const double = vi.fn((value: number) => value * 2);

		const mapped = settle<number, Error>(Promise.reject(offline), toError).map(double);

		expect((await mapped).err()).toBe(offline);
		await expect(mapped.unwrapOr(0)).resolves.toBe(0);
		expect(double).not.toHaveBeenCalled();
	});

	it("maps the error in one step, into a SafePromise whose methods chain", async () => {
		const offline = new Error("offline");

		const mapped = settle(Promise.reject(offline), toError).mapErr(
			(error) => new HttpError(503, { cause: error }),
		);

		// Compiles only because mapErr made the error an HttpError.
		const status: number | undefined = (await mapped).err()?.status;
		expect(status).toBe(503);
		await expect(mapped.unwrapOr("cached")).resolves.toBe("cached");
	});

	it("keeps the same value through mapErr", async () => {
		const mapped = settle(Promise.resolve(1), toError).mapErr(() => new HttpError(503));

		await expect(mapped.unwrap()).resolves.toBe(1);
	});

	it("inspects the value in one step, on a success only, keeping the Result", async () => {
		const seen = vi.fn();
		const missed = vi.fn();

		const inspected = settle(Promise.resolve(1), toError).inspect(seen).inspectErr(missed);

		await expect(inspected.unwrap()).resolves.toBe(1);
		expect(seen).toHaveBeenCalledWith(1);
		expect(missed).not.toHaveBeenCalled();
	});

	it("inspects the error in one step, on a failure only, keeping the Result", async () => {
		const offline = new Error("offline");
		const seen = vi.fn();
		const missed = vi.fn();

		const inspected = settle(Promise.reject(offline), toError).inspectErr(seen).inspect(missed);

		expect((await inspected).err()).toBe(offline);
		expect(seen).toHaveBeenCalledWith(offline);
		expect(missed).not.toHaveBeenCalled();
	});

	it("tests the value or the error in one step", async () => {
		const succeeded = settle(Promise.resolve(2), toError);
		const failed = settle(Promise.reject(new HttpError(404)), toHttpError);

		await expect(succeeded.isOkAnd((n) => n > 1)).resolves.toBe(true);
		await expect(succeeded.isErrAnd(() => true)).resolves.toBe(false);
		await expect(failed.isErrAnd((error) => error.status === 404)).resolves.toBe(true);
		await expect(failed.isOkAnd(() => true)).resolves.toBe(false);
	});

	it("chains an async step in one step, awaiting the SafePromise it gives", async () => {
		const user = settle(Promise.resolve({ id: 7 }), toError);

		const orders = user.andThen((value) =>
			settle(Promise.resolve([`order of ${value.id}`]), toError),
		);

		await expect(orders.unwrap()).resolves.toEqual(["order of 7"]);
	});

	it("chains a step giving a plain Result", async () => {
		const doubled = settle(Promise.resolve(2), toError).andThen((n) => Result.ok(n * 2));

		await expect(doubled.unwrap()).resolves.toBe(4);
	});

	it("stops at the first failure, typed with either step's error", async () => {
		const missing = new HttpError(404);
		const toDbError = (thrown: unknown) => new DbError("orders", { cause: thrown });
		const next = vi.fn(() => settle(Promise.resolve(["order"]), toDbError));

		const fromFirst = settle(Promise.reject(missing), toHttpError).andThen(next);
		const fromSecond = settle(Promise.resolve(1), toHttpError).andThen(() =>
			settle(Promise.reject(new Error("locked")), toDbError),
		);

		// Compile only because each chain's error is HttpError | DbError.
		const first: HttpError | DbError | undefined = (await fromFirst).err();
		const second: HttpError | DbError | undefined = (await fromSecond).err();
		expect(first).toBe(missing);
		expect(next).not.toHaveBeenCalled();
		expect(second).toBeInstanceOf(DbError);
	});

	it("recovers in one step, awaiting the SafePromise orElse's function gives", async () => {
		const recovered = settle<string, Error>(Promise.reject(new Error("offline")), toError).orElse(
			(error) => settle(Promise.resolve(`cached, ${error.message}`), toError),
		);

		await expect(recovered.unwrap()).resolves.toBe("cached, offline");
	});

	it("keeps the same value through orElse, never calling its function", async () => {
		const recover = vi.fn(() => Result.ok(0));

		const kept = settle(Promise.resolve(1), toError).orElse(recover);

		await expect(kept.unwrap()).resolves.toBe(1);
		expect(recover).not.toHaveBeenCalled();
	});

	it("rejects with what andThen's function throws, its only way to reject", async () => {
		const chained = settle(Promise.resolve(1), toError).andThen(() => {
			throw new Error("boom");
		});

		await expect(chained).rejects.toThrow("boom");
	});

	it("rejects with what map's function throws, its only way to reject", async () => {
		const mapped = settle(Promise.resolve(1), toError).map(() => {
			throw new Error("boom");
		});

		await expect(mapped).rejects.toThrow("boom");
	});

	it("rejects with what unwrapOrElse's function throws, its only way to reject", async () => {
		const settled = settle(Promise.reject(new Error("offline")), toError);

		await expect(
			settled.unwrapOrElse(() => {
				throw new Error("no cache");
			}),
		).rejects.toThrow("no cache");
	});

	it("gives undefined from ok(), or the fallback from unwrapOr, in one step on a failure, never rejecting", async () => {
		const settled = settle(Promise.reject(new Error("no")), toError);

		await expect(settled.ok()).resolves.toBeUndefined();
		const fallen: Promise<string | null> = settled.unwrapOr(null);
		await expect(fallen).resolves.toBeNull();
	});
});

describe("settleCall", () => {
	/** A call typed to return a promise, which throws while working out what to return. */
	function throwsFirst(): Promise<number> {
		throw new Error("now");
	}

	it("gives a Result at once for a value", () => {
		const result = settleCall(() => 42, toError);

		expect("then" in result).toBe(false);
		expect(result.unwrap()).toBe(42);
	});

	it("gives a SafePromise for a promise", async () => {
		const result = settleCall(async () => "done", toError);

		expect(result).toBeInstanceOf(Promise);
		expect((await result).unwrap()).toBe("done");
	});

	it("gives a failed Result for a throw, readable at once", () => {
		const result = toResult(settleCall(throwsFirst, toError));

		expect(result.isErr()).toBe(true);
		expect(result.err()?.message).toBe("now");
	});

	it("turns a thrown non-Error into an Error, keeping it as the cause", () => {
		const result = toResult(
			settleCall(() => {
				throw "a string";
			}, toError),
		);

		expect(result.err()).toMatchObject({ message: "a string", cause: "a string" });
	});

	it("converts a throw, or a rejection, with the converter given", async () => {
		const thrown = toResult(settleCall(throwsFirst, toHttpError));
		const rejected = await settleCall(() => Promise.reject(new HttpError(404)), toHttpError);

		expect(thrown.err()).toMatchObject({ status: 500 });
		expect(rejected.err()).toMatchObject({ status: 404 });
	});

	it("gives a plain Result for a throw when awaited, as a promise would", async () => {
		const result = await settleCall(throwsFirst, toError);

		expect(result.err()?.message).toBe("now");
		expect("then" in result).toBe(false);
	});
});

/** The Result settleCall gave at once; fails the test when it gave a SafePromise instead. */
function toResult<E extends Error>(settled: Result<unknown, E> | SafePromise<unknown, E>) {
	if (settled instanceof Promise) throw new Error("expected a Result at once");
	return settled;
}
