/**
 * Reading numbers out of text, as durations and retry shorthands are written.
 */

/**
 * The number `text` is, or null when it is none. Number reads empty or blank text as 0, so that is
 * ruled out first:
 *   "1.5" → 1.5;  "2" → 2;  "1e3" → 1,000;  "" → null;  " " → null;  "fast" → null
 */
export function readNumber(text: string): number | null {
	if (text.trim() === "") return null;
	const value = Number(text);
	if (Number.isNaN(value)) return null;
	return value;
}
