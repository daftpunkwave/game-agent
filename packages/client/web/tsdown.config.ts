/**
 * Responsibilities: Build the Web boot shell for the Vite front end, under `lib/static/`.
 * Contracts: Bundles the tsc output of `src/index.ts` and `src/apply-injections.ts` as ESM, keeping bare imports
 * and stylesheet imports for Vite; the `browser` conditions of the package exports point at the results.
 * Constraints: Runs in the Client pass only, after `tsc -b`.
 */
import { clientShell } from '../tsdown.client.ts'

export default clientShell(import.meta.dirname, ['index', 'apply-injections'])
