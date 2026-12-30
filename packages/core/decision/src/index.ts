/**
 * Responsibilities: Public entry of the bounded decision package used by AI nodes.
 * Contracts: Re-exports the model port, the scripted model, and the decision engine.
 * Constraints: The generic Agent loop owns turns; game providers depend on this package, never the reverse.
 */
export * from './engine.ts'
export * from './model.ts'
