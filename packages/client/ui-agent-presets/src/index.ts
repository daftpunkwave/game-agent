/**
 * Responsibilities: Make the Agent Presets settings plugin mountable by the Host Loader.
 * Contracts: The package manifest declares its browser entry.
 * Constraints: Preset reads and writes belong to the existing Host services.
 */

/** Mount the browser capability without registering a Host service. */
export function apply(): void {}
