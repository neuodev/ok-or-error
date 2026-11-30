import { DbError, HttpError, toHttpError } from "@test/errors";
import { buildFlaky } from "@test/flaky";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RetryPolicy } from "@/policy";
import type { Result } from "@/result";
import { createSafe, type Safe, safe } from "@/safe";

describe("safe, given a function", () => {
	it("returns the value of a function that succeeds, at once", () => {
		const result = safe(() => 42);

		expect(result.succeeded()).toBe(true);
		expect(result.unwrap()).toBe(42);
	});

	it("captures what a failing function throws", () => {
		const result = safe(() => {
			throw new Error("boom");
		});

		expect(result.errored()).toBe(true);
		expect(result.error()?.message).toBe("boom");
		expect(() => result.unwrap("could not do it")).toThrow("could not do it");
	});
});

describe("safe, given a function returning a promise", () => {
	it("resolves to the value of a promise that succeeds", async () => {
		expect((await safe(async () => "done")).unwrap()).toBe("done");
		await expect(safe(async () => "done").unwrap()).resolves.toBe("done");
	});

	it("captures a rejection", async () => {
		const rejected = await safe(async () => {
			throw new Error("later");
		});

		expect(rejected.error()?.message).toBe("later");
	});
});

describe("safe, given a function typed to return a promise, which throws before it does", () => {
	/** A call that throws while working out what to return. */
	function throwsFirst(): Promise<number> {
		throw new Error("now");
	}

	it("gives a plain Result when awaited, as any promise would", async () => {
		const result = await safe(throwsFirst);

		expect(result.error()?.message).toBe("now");
		expect("then" in result).toBe(false);
	});

	it("goes down .then, as a promise does", async () => {
		const message = await safe(throwsFirst).then((result) => result.error()?.message);

		expect(message).toBe("now");
	});

	it("takes .catch and .finally, as a promise does, and never rejects", async () => {
		const finished = vi.fn();

		const caught = await safe(throwsFirst).catch(() => "rejected");
		await safe(throwsFirst).finally(finished);

		expect(caught).not.toBe("rejected");
		expect(finished).toHaveBeenCalledOnce();
	});

	it("fails when unwrapped in one step, inside an await", async () => {
		const unwrap = async () => await safe(throwsFirst).unwrap("could not do it");

		await expect(unwrap()).rejects.toThrow("could not do it");
	});
});

describe("safe, given a promise", () => {
	it("settles it", async () => {
		expect((await safe(Promise.resolve(1))).unwrap()).toBe(1);
		expect((await safe(Promise.reject(new Error("no")))).errored()).toBe(true);
	});

	it("unwraps in one step", async () => {
		await expect(safe(Promise.resolve(1)).unwrap()).resolves.toBe(1);
		await expect(safe(Promise.reject(new Error("no"))).unwrap("saving")).rejects.toThrow("saving");
	});
});

describe("safe, given a function and a policy", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("tries again as the policy says", async () => {
		const flaky = buildFlaky(1);
		const policy: RetryPolicy = {
			maximumAttempts: 2,
			initialInterval: "1s",
			backoffCoefficient: 1,
			maximumInterval: "1s",
		};

		const retried = safe(flaky.fn, policy);
		await vi.advanceTimersByTimeAsync(1_000);

		expect((await retried).unwrap()).toBe("done");
		expect(flaky.calls.count).toBe(2);
	});

	it("tries again as a shorthand policy says", async () => {
		const flaky = buildFlaky(1);

		const retried = safe(flaky.fn, "2x/1s/1/1s");
		await vi.advanceTimersByTimeAsync(1_000);

		expect((await retried).unwrap()).toBe("done");
		expect(flaky.calls.count).toBe(2);
	});
});

describe("safe's types", () => {
	it("says by its type what comes back", async () => {
		// A Result at once, with no await: these would not compile on a SafePromise.
		expect(safe(() => 1).unwrap() + 1).toBe(2);
		expect(safe(() => JSON.parse("1")).succeeded()).toBe(true);
		expect(safe(() => null).unwrap()).toBeNull();
		expect(safe(() => undefined).unwrap()).toBeUndefined();

		// A SafePromise, whose unwrap gives a promise of the value.
		const doubled: Promise<number> = safe(async () => 1).unwrap();
		const given: Promise<number> = safe(Promise.resolve(1)).unwrap();
		expect(await doubled).toBe(1);
		expect(await given).toBe(1);
	});

	it("says either, for a function whose return type says nothing, which awaiting settles", async () => {
		const returnsPromise = (): unknown => Promise.resolve(1);
		const returnsValue = (): unknown => 1;

		// Awaited, a Result, whichever it was: this would not compile on the union itself.
		expect((await safe(returnsPromise)).unwrap()).toBe(1);
		expect((await safe(returnsValue)).unwrap()).toBe(1);
	});

	it("takes a policy only with a function returning a promise", () => {
		const policy: RetryPolicy = {
			maximumAttempts: 1,
			initialInterval: 1,
			backoffCoefficient: 1,
			maximumInterval: 1,
		};

		// @ts-expect-error a promise cannot be tried again
		safe(Promise.resolve(1), policy);
		// @ts-expect-error only what returns a promise can wait between attempts
		safe(() => 1, policy);
	});

	it("takes a shorthand only with every part, an x on its attempts, and units on its intervals", async () => {
		const call = async () => 1;

		expect(await safe(call, "1x/1s/1/1s").unwrap()).toBe(1);
		// @ts-expect-error the maximum interval is missing
		expect(() => safe(call, "1x/1s/1")).toThrow("Not a retry policy");
		// @ts-expect-error the attempts need their x
		expect(() => safe(call, "1/1s/1/1s")).toThrow("Not a retry policy");
		// @ts-expect-error an interval needs its unit
		expect(() => safe(call, "1x/1000/1/1s")).toThrow("Not a retry policy");
	});
});

describe("createSafe", () => {
	/** A safe whose errors are HttpErrors. */
	const safeHttp = createSafe(toHttpError);

	/** A safe whose errors are DbErrors, every failure blamed on the users table. */
	const safeDb = createSafe((thrown) => new DbError("users", { cause: thrown }));

	it("gives the plain safe's Results, its errors of the type it converts to", () => {
		const result = safeHttp(() => {
			throw new HttpError(404);
		});

		if (!result.errored()) throw new Error("expected a failure");
		// Compiles only because the error is an HttpError, not just an Error.
		const status: number = result.error().status;
		expect(status).toBe(404);
	});

	it("converts anything else thrown, keeping it as the cause", () => {
		const reset = new Error("reset");

		const result = safeHttp(() => {
			throw reset;
		});

		expect(result.error()).toBeInstanceOf(HttpError);
		expect(result.error()).toMatchObject({ status: 500, cause: reset });
	});

	it("converts a rejection, whether given the promise or a function returning it", async () => {
		const given = await safeHttp(Promise.reject(new HttpError(503)));
		const called = await safeDb(() => Promise.reject(new Error("locked")));

		expect(given.error()?.status).toBe(503);
		expect(called.error()?.table).toBe("users");
		expect(called.error()?.cause).toMatchObject({ message: "locked" });
	});

	it("keeps successes as they are", async () => {
		expect(safeHttp(() => 1).unwrap()).toBe(1);
		await expect(safeDb(Promise.resolve("row")).unwrap()).resolves.toBe("row");
	});

	describe("with a policy", () => {
		beforeEach(() => {
			vi.useFakeTimers();
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it("gives the last failure converted once, not once per attempt over again", async () => {
			const flaky = buildFlaky(5);

			const retried = safeHttp(flaky.fn, "3x/1s/1/1s");
			await vi.advanceTimersByTimeAsync(2_000);
			const error = (await retried).error();

			expect(error).toMatchObject({ status: 500 });
			expect(error?.cause).toMatchObject({ message: "failure 3" });
		});
	});

	it("types every Result and SafePromise with its error", async () => {
		const fromPromise: Result<number, HttpError> = await safeHttp(Promise.resolve(1));
		const fromCall: Result<number, DbError> = safeDb(() => 1);
		const typed: Safe<HttpError> = safeHttp;

		expect(fromPromise.unwrap()).toBe(1);
		expect(fromCall.unwrap()).toBe(1);
		expect(typed).toBe(safeHttp);
		// @ts-expect-error a DbError is not an HttpError
		const wrong: Result<number, HttpError> = safeDb(() => 1);
		expect(wrong.unwrap()).toBe(1);
	});
});
