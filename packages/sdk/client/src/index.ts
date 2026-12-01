/**
 * TypeScript client SDK for the game-agent runtime: spawn the
 * same-version `game-agent --profile sdk` runtime as a subprocess and drive agent
 * turns over stdio JSON-RPC. `GameAgent` is the high-level run API;
 * `RigClient` is the lower-level protocol client. A pure library — it
 * registers nothing on a Kernel context; named profiles and ordered patch
 * files customize the runtime process it spawns.
 *
 * @module @game-agent/sdk-client
 */

export { GameAgent, RigSession, validatedSessionEvent } from './api.ts'
export type { RunOptions } from './api.ts'
export {
  RigClient,
  RequestTimeoutError,
  SdkProtocolError,
  TransportClosedError,
} from './client.ts'
export type { NotificationSubscription } from './client.ts'
export { JsonRpcResponseError } from '@game-agent/sdk-protocol'
export type {
  ContentBlock,
  SdkEncodedImageBlock,
  SdkPromptContentBlock,
  SdkUserQuestionAnswer,
  SdkUserQuestionResult,
  SdkUserQuestionRequest,
  GameAgentOptions,
  RigClientOptions,
  RigNotification,
  NotificationFilter,
  RunResult,
} from './types.ts'
