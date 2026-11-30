/**
 * Lengths of time, written with their unit where they are set, and waiting one out. Read here
 * rather than by a dependency, as the package has none.
 */
import { readNumber } from "@/number";

/** The units a duration is written in, "ms" first, so "500ms" is never read as 500m and an "s". */
const UNITS = ["ms", "s", "m", "h", "d"] as const;

/** A unit a duration is written in: milliseconds, seconds, minutes, hours or days. */
type Unit = (typeof UNITS)[number];

/** Milliseconds in a second. */
const MS_PER_SECOND = 1_000;

/** Seconds in a minute. */
const SECONDS_PER_MINUTE = 60;

/** Minutes in an hour. */
const MINUTES_PER_HOUR = 60;

/** Hours in a day. */
const HOURS_PER_DAY = 24;

/**
 * Milliseconds in one of each unit:
 *   s → 1,000;  m → 60 × 1,000 = 60,000;  h → 60 × 60,000 = 3,600,000;  d → 24 × 3,600,000
 */
const MS_BY_UNIT: Record<Unit, number> = {
	ms: 1,
	s: MS_PER_SECOND,
	m: SECONDS_PER_MINUTE * MS_PER_SECOND,
	h: MINUTES_PER_HOUR * SECONDS_PER_MINUTE * MS_PER_SECOND,
	d: HOURS_PER_DAY * MINUTES_PER_HOUR * SECONDS_PER_MINUTE * MS_PER_SECOND,
};

/**
 * A length of time: a number followed by its unit, with no space, or a number of milliseconds, so a
 * setting says its unit where it is written:
 *   "500ms", "2s", "1.5m", "1h", "1d"   or   2_000
 */
export type Duration = DurationText | number;

/** A duration written as text: a number followed by its unit, with no space: "500ms", "1.5m". */
export type DurationText = `${number}${Unit}`;

/**
 * A duration in milliseconds. A string its type rules out, which only untyped code can pass,
 * throws rather than becoming a wait nobody asked for:
 *   "500ms" → 500;  "2s" → 2,000;  "1.5m" → 1.5 × 60,000 = 90,000;  2_000 → 2,000
 *   "soon" → throws Error('Not a duration: "soon"')
 */
export function toMs(duration: Duration): number {
	if (typeof duration === "number") return duration;
	const ms = readDuration(duration);
	if (ms === null) throw new Error(`Not a duration: "${duration}"`);
	return ms;
}

/**
 * A duration's text in milliseconds, or null when it is not one:
 *   "1.5m" → unit "m", amount "1.5" → 1.5 × 60,000 = 90,000
 *   "soon" → no unit → null;  "ms" → no amount → null;  "fasts" → "fast" is no number → null
 */
export function readDuration(text: string): number | null {
	const unit = UNITS.find((candidate) => text.endsWith(candidate));
	if (unit === undefined) return null;

	/** What comes before the unit: "1.5" in "1.5m". */
	const amount = readNumber(text.slice(0, -unit.length));
	if (amount === null) return null;

	return amount * MS_BY_UNIT[unit];
}

/**
 * The timer every runtime this runs in has (Node, Workers, browsers). It is declared here, as the
 * package assumes no runtime's globals (tsconfig.json, `types`).
 */
declare function setTimeout(callback: () => void, ms: number): unknown;

/** Resolves once `duration` has passed: sleep("2s"), sleep(500). */
export function sleep(duration: Duration): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, toMs(duration)));
}
