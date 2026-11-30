/**
 * Flaky calls, as a network call or a busy service is: they fail a set number of times, then answer.
 */

/** A flaky call, and how often it was called. */
export type Flaky = {
	/** Fails while `calls.count` is within the failures asked for, then answers "done". */
	fn: () => Promise<string>;
	/** How often `fn` was called; read after each wait to see when an attempt was made. */
	calls: { count: number };
};

/**
 * A call that rejects `failures` times, then answers "done"; each failure says which it was:
 *   buildFlaky(2) → rejects "failure 1", rejects "failure 2", resolves "done", resolves "done"
 */
export function buildFlaky(failures: number): Flaky {
	const calls = { count: 0 };
	const fn = async () => {
		calls.count += 1;
		if (calls.count <= failures) throw new Error(`failure ${calls.count}`);
		return "done";
	};
	return { fn, calls };
}

/**
 * A call that throws before any promise exists the first `failures` times, as a call does when its
 * arguments are checked first, then resolves "done":
 *   buildEager(1) → throws "eager 1", resolves "done"
 */
export function buildEager(failures: number): Flaky {
	const calls = { count: 0 };
	const fn = (): Promise<string> => {
		calls.count += 1;
		if (calls.count <= failures) throw new Error(`eager ${calls.count}`);
		return Promise.resolve("done");
	};
	return { fn, calls };
}
