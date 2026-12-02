/**
 * Responsibilities: Entry of the run-event projection shared by every writer of the run-event stream.
 * Contracts: Re-exports the projector (`createRunEventProjector`, `RunEvent`, `RunEventSource`, `RunStepUsage`) and
 *   the line bound (`boundJsonLine`, `MAX_STRING_BYTES`, `MAX_EVENT_BYTES`). The headless `--json` stream projects the
 *   events of its own Agent with it; a remote client projects the wire events it follows with it, so both emit the
 *   same vocabulary.
 * Constraints: No runtime dependencies, no kernel augmentation, and no Node.js-only API, so Host code, Node-hosted
 *   Client code, and browser code can all import it.
 * @module @game-agent/session-run-events
 */

export { boundJsonLine, MAX_EVENT_BYTES, MAX_STRING_BYTES } from './bound.ts'
export { createRunEventProjector } from './project.ts'
export type { RunEvent, RunEventProjector, RunEventSource, RunStepUsage } from './project.ts'
