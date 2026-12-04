/**
 * Responsibilities: clientBundle -> lib/client.js.
 * Contracts: src/client/index.ts -> tsc -> clientBundle.
 * Constraints: GAME_AGENT_BUILD_FACE=client; tsc -b.
 */
import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(import.meta.dirname)
