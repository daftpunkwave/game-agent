/**
 * Responsibilities: Public entry of the shared contracts package.
 * Contracts: Re-exports JSON, game-protocol, and cognition-facing types, the schema validator, and action metadata parsing.
 * Constraints: Contains no runtime state; every package may depend on it, and it depends on nothing.
 */
export * from './json.ts'
export * from './action-semantics.ts'
export * from './resource-coordination.ts'
export * from './takeover.ts'
export type * from './game.ts'
export { MCP_DISPATCH_FENCE_META_KEY, MCP_IDEMPOTENCY_META_KEY } from './game.ts'
export type * from './agent.ts'
