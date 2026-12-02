/**
 * Responsibilities: Build this library for static linking into the Web front end, under `lib/static/`.
 * Contracts: Bundles the tsc output of `src/index.ts` as ESM with the Client module manifest export; the
 * `browser` condition of the package root export points at the result.
 * Constraints: Runs in the Client pass only, after `tsc -b`.
 */
import { staticLinked } from '../tsdown.client.ts'

export default staticLinked(import.meta.dirname)
