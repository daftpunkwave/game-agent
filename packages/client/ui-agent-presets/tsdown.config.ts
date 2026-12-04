/**
 * Responsibilities: Bundle the Agent Presets page for the browser plugin loader.
 * Contracts: The shared Client preset emits the package's lib/client.js artifact.
 * Constraints: Run in the Client build after TypeScript compilation.
 */
import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(import.meta.dirname)
