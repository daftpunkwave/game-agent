/**
 * Responsibilities: Build this package's browser plugin artifact, `lib/client.js`, for the Client module loader.
 * Contracts: Bundles the tsc output of `src/client/index.ts` through the shared Client preset.
 * Constraints: Runs in the Client pass only, after `tsc -b`.
 */
import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(import.meta.dirname)
