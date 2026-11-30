/**
 * ok-or-error: failures as values instead of `try`/`catch`. `safe` takes a promise or a function, and
 * optionally a retry policy, and gives a Result, or a promise of one that never rejects:
 *
 *   const parsed = safe(() => JSON.parse(text));     → Result, at once
 *   const saved = await safe(save(row));             → Result, once settled
 *   const user = await safe(() => fetchUser(id), {   → Result, after up to 3 attempts
 *     maximumAttempts: 3, initialInterval: "500ms", backoffCoefficient: 2, maximumInterval: "5s",
 *   });
 *   const user = await safe(() => fetchUser(id), "3/500ms/2/5s");   → the same policy, shorthand
 *
 * `createSafe` makes a `safe` whose errors are a type of your own, from what turns a throw into one:
 *
 *   const safeHttp = createSafe((thrown) => HttpError.from(thrown));
 *   const user = await safeHttp(fetchUser(id));      → Result<User, HttpError>
 *
 * Result is exported as a type only: results come from `safe`, never `new`.
 */
export type { RetryPolicy, RetryPolicyShorthand } from "@/policy";
export type { Convert, Errored, Result, Succeeded } from "@/result";
export { createSafe, type Safe, type SafeOf, safe } from "@/safe";
export type { SafePromise } from "@/settle";
export type { Duration, DurationText } from "@/time";
