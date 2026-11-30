/**
 * Errors of our own, as a caller of `createSafe` writes them: one per kind of failure, each carrying
 * what its callers branch on, and what turns anything thrown into one.
 */

/** The status a failure with none of its own is given: Internal Server Error. */
export const UNKNOWN_STATUS = 500;

/** A failed HTTP call, with the status it answered. */
export class HttpError extends Error {
	/** The status it answered: 404, 500… */
	readonly status: number;

	constructor(status: number, options?: ErrorOptions) {
		super(`HTTP ${status}`, options);
		this.name = "HttpError";
		this.status = status;
	}
}

/**
 * Anything thrown as an HttpError: one already is kept, anything else is a 500, its cause what was
 * thrown:
 *   new HttpError(404) → itself;  new Error("reset") → HttpError(500), its cause that Error
 */
export function toHttpError(thrown: unknown): HttpError {
	if (thrown instanceof HttpError) return thrown;
	return new HttpError(UNKNOWN_STATUS, { cause: thrown });
}

/** A failed database query, with the table it ran against. */
export class DbError extends Error {
	/** The table the query ran against: "users". */
	readonly table: string;

	constructor(table: string, options?: ErrorOptions) {
		super(`Query on ${table} failed`, options);
		this.name = "DbError";
		this.table = table;
	}
}
