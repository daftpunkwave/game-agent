/**
 * Responsibilities: The one failure type of the attach client, carrying its process exit code.
 * Contracts: Exit codes: 2 usage, 3 host unreachable or token rejected, 4 session not found, 5 disconnected longer
 *   than the reconnect timeout. Messages never contain the launch token.
 * Constraints: Plain data; printing and exiting belong to the command entry.
 */

/** Process exit codes of `game-agent attach`. */
export type AttachExitCode = 2 | 3 | 4 | 5

/** A failure the command reports as one line on standard error before exiting with `exitCode`. */
export class AttachError extends Error {
  /**
   * @param message - one-line description without the launch token.
   * @param exitCode - the process exit code.
   */
  constructor(message: string, readonly exitCode: AttachExitCode) {
    super(message)
    this.name = 'AttachError'
  }
}
