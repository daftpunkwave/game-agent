/**
 * Types for the TypeScript SDK client: launch options, notification shapes,
 * and owned activity results.
 *
 * @module @game-agent/sdk-client/types
 */

import type { ContentBlock, ReasoningEffortId } from '@game-agent/llm'
import type { SdkPromptContentBlock, SdkUserQuestionResult, SdkUserQuestionRequest } from '@game-agent/sdk-protocol'
import type { SessionEvent } from '@game-agent/session'

/** One server-to-client notification as received off the wire. */
export interface RigNotification {
  /** The JSON-RPC notification method name. */
  method: string
  /** The raw params object; see `RigSdkNotificationMap` for the shapes per method. */
  params: Record<string, unknown>
}

/** Predicate deciding whether a subscription receives a notification. */
export type NotificationFilter = (notification: RigNotification) => boolean

/** Launch and timeout options for {@link RigClient}. */
export interface RigClientOptions {
  /** Answer or dismiss runtime questions; observe the signal to release host work on runtime cancellation. */
  onUserQuestion?: (request: SdkUserQuestionRequest, context: { signal: AbortSignal }) => Promise<SdkUserQuestionResult>
  /** Absolute or caller-relative gameAgent CLI module; omitted resolves this package's same-version dependency. */
  gameAgentBin?: string
  /** Named profile serving the SDK protocol (default `sdk`). */
  profile?: string
  /** Ordered per-launch profile patches; relative paths resolve before spawn. */
  patches?: string[]
  /** Explicit game-agent home for this child; relative paths resolve before spawn. */
  gameAgentHome?: string
  /** Working directory for the gameAgent process itself. */
  processCwd?: string
  /**
   * The complete child environment, read when {@link RigClient.start}
   * spawns. `undefined` reads the parent env at that time; passing an object
   * reads that object at spawn and replaces the parent environment entirely, so callers own
   * credential policy (see `scrubbedParentEnv` in `@game-agent/subprocess`
   * for the shared scrub-then-merge base).
   */
  env?: NodeJS.ProcessEnv
  /** Bound (ms) on the initial profile handshake (default 10000). */
  initializeTimeoutMs?: number
  /** Per-request timeout (ms); `undefined` waits indefinitely (a turn can legitimately run long). */
  requestTimeoutMs?: number
  /** Bound (ms) on the protocol `shutdown` exchange inside `close()` (default 1000). */
  shutdownTimeoutMs?: number
  /** Grace (ms) for the runtime's stdin-EOF quiesce during `close()` (default 6000). */
  disposeEofGraceMs?: number
  /** Termination confirmation window (ms) after SIGTERM/SIGKILL during `close()` (default 3000). */
  disposeGraceMs?: number
}

/** Options for the high-level {@link GameAgent} wrapper. */
export interface GameAgentOptions extends RigClientOptions {
  /** Workspace cwd recorded on every SDK-created session (default: the process cwd, else `process.cwd()`). */
  cwd?: string
  /** Provider route for SDK-created agents (default `messages`). */
  provider?: string
  /** Model for SDK-created agents (default `example-flash`). */
  model?: string
  /** Adapter-owned reasoning effort for the selected provider/model route. */
  reasoningEffort?: ReasoningEffortId
  /** Maximum output tokens for each conversation-model request. */
  maxTokens?: number
  /** Enable server approval requests; install client.onRequest() after client.start() and before runtime.start(). */
  approvalRequests?: boolean
}

/** Result of one SDK input, including the model activity or native operation it owns. */
export interface RunResult {
  /** The session the activity ran on. */
  sessionId: string
  /** Final assistant text (empty when absent), native state-only result text, or a failure diagnostic. */
  finalResponse: string
  /** Model turn ending or native operation outcome; null when no terminal reason was recorded. */
  finishReason: string | null
  /** Every `session.event` payload for the root session, in wire order. */
  events: SessionEvent[]
  /** Every notification for the root session and discovered descendants, in wire order. */
  notifications: RigNotification[]
}

/** Re-exported content-block alias so SDK callers need no extra import. */
export type { ContentBlock }
export type { SdkPromptContentBlock }
export type { SdkEncodedImageBlock } from '@game-agent/sdk-protocol'
export type { SdkUserQuestionAnswer, SdkUserQuestionResult, SdkUserQuestionRequest } from '@game-agent/sdk-protocol'
