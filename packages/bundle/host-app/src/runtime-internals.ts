/**
 * Process streams the host runtime writes, kept out of the package entry so
 * substituting them in tests adds no public package API.
 * @module @game-agent/host-app/runtime-internals
 */

/** The process streams the host runtime writes; tests substitute captures. */
export const internals: {
  stdout: { write(chunk: string): unknown }
  stderr: { write(chunk: string): unknown }
} = {
  stdout: process.stdout,
  stderr: process.stderr,
}
