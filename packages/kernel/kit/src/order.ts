/**
 * Responsibilities: Define the repository's single string order for sort comparators.
 * Contracts: `compareCodeUnits` orders strings by UTF-16 code units, the order of the `<` and `>` operators and of
 * `Array.prototype.sort()` without a comparator; it returns a negative number, zero, or a positive number and returns
 * zero only for identical strings.
 * Constraints: Must not depend on the locale, the ICU data, or the Node.js version, because sorted output feeds
 * generated files, hashes, cache keys, persisted data, and model prompts that must be identical on every machine.
 */

/**
 * Compare two strings by their UTF-16 code units, for use as a sort comparator.
 *
 * `String.prototype.localeCompare` is not used because its result depends on the runtime's default locale and ICU
 * version, and it can report distinct strings (canonically equivalent Unicode sequences) as equal, which makes the
 * sorted order depend on the input order.
 * @param left - the first string.
 * @param right - the second string.
 * @returns a negative number when `left` sorts first, a positive number when `right` sorts first, and zero only when
 * the strings are identical.
 */
export function compareCodeUnits(left: string, right: string): number {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}
