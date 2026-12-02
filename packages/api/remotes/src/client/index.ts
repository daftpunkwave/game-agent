/** Platform-neutral assembly of generated Host Remote contributions. */

import type { Context } from '@game-agent/kernel'
import agentPresetsRemote from '@game-agent/agent-preset-registry/remote'
import userQuestionsRemote from '@game-agent/user-questions/remote'
import commandsRemote from '@game-agent/commands/remote'
import settingsControllerRemote from '@game-agent/api-settings-controller/remote'
import goalsRemote from '@game-agent/goal/remote'
import scheduleRemote from '@game-agent/schedule/remote'
import llmRemote from '@game-agent/llm/remote'
import mcpManagerRemote from '@game-agent/mcp-manager/remote'
import toolResultsRemote from '@game-agent/client-ui-trajectory/remote'
import actionCardsRemote from '@game-agent/action-cards/remote'
import pluginInventoryRemote from '@game-agent/host-plugin-inventory/remote'
import messageFeedbackRemote from '@game-agent/message-feedback/remote'
import permissionPresetsRemote from '@game-agent/permission-presets/remote'
import sessionFeedbackRemote from '@game-agent/command-feedback/remote'
import fileUploadsRemote from '@game-agent/client-file-upload/remote'
import sessionReferencesRemote from '@game-agent/session-reference/remote'
import subagentsRemote from '@game-agent/subagent/remote'
import sessionStatusRemote from '@game-agent/client-ui-session-status/remote'
export type {} from '@game-agent/client-ui-session-status/remote'
import sessionRemote from '@game-agent/api-session-controller/remote'
import jobRemote from '@game-agent/api-job-controller/remote'
import workspaceRemote from '@game-agent/api-workspace-controller/remote'
import terminalRemote from '@game-agent/api-terminal-controller/remote'
import workspaceFilesRemote from '@game-agent/api-workspace-files/remote'
import webRemote from '@game-agent/web/remote'
import type { ClientRemote } from '@game-agent/api-remote-gateway/client'

export type { ClientRemote } from '@game-agent/api-remote-gateway/client'
export type { McpManagedServerStatus, McpManagedServerView } from '@game-agent/mcp-manager/types'
export type {} from '@game-agent/mcp-manager/remote'
export type {} from '@game-agent/client-ui-trajectory/remote'
export type {} from '@game-agent/action-cards/remote'
export type { PluginInventorySnapshot } from '@game-agent/host-plugin-inventory/types'
export type {} from '@game-agent/agent-preset-registry/remote'
export type {} from '@game-agent/user-questions/remote'
export type {} from '@game-agent/commands/remote'
export type {} from '@game-agent/web/remote'
export type {} from '@game-agent/api-settings-controller/remote'
export type {} from '@game-agent/goal/remote'
export type {} from '@game-agent/schedule/remote'
export type {} from '@game-agent/llm/remote'
export type {} from '@game-agent/host-plugin-inventory/remote'
export type {} from '@game-agent/message-feedback/remote'
export type {} from '@game-agent/permission-presets/remote'
export type {} from '@game-agent/command-feedback/remote'
export type {} from '@game-agent/client-file-upload/remote'
export type {} from '@game-agent/session-reference/remote'
export type {} from '@game-agent/subagent/remote'
export type * from '@game-agent/subagent/client'
export type {} from '@game-agent/api-session-controller/remote'
export type * from '@game-agent/api-session-controller/types'
export type {} from '@game-agent/api-job-controller/remote'
export type * from '@game-agent/api-job-controller/types'
export type {} from '@game-agent/api-workspace-controller/remote'
export type * from '@game-agent/api-workspace-controller/types'
export type {} from '@game-agent/api-workspace-files/remote'
export type * from '@game-agent/api-workspace-files/types'
export type {} from '@game-agent/api-terminal-controller/remote'
export type * from '@game-agent/api-terminal-controller/types'
// The forwarded-event allowlist's selection seat: without it in the consumer's
// compilation face `TypertRemoteEvent` is `never` and every `$on` call fails.
export type { ApiRemoteForwardedEvent } from '../types.ts'
// The owner packages' client-safe `./types` exports supply the `Events`
// signatures `$on` hands to a listener, so a consumer reads the very
// declaration the Host emits rather than a flattened restatement of it.
export type {} from '@game-agent/commands/types'
export type {} from '@game-agent/web/types'
export type {} from '@game-agent/credentials/types'
export type {} from '@game-agent/llm/types'
export type {} from '@game-agent/agent-preset-registry/types'
export type {} from '@game-agent/permission-presets/types'
export type {} from '@game-agent/settings/types'
export type {} from '@game-agent/user-approval/types'
export type {} from '@game-agent/user-questions/types'
export type {} from '@game-agent/api-session-controller/types'

/**
 * The carrier's Client-facing types, re-exported so a business package names one
 * assembly package instead of both this facade and the Connection plugin. Type-only:
 * the carrier's runtime values stay behind their own module edge.
 */
export type {
  ConnectionHandle, ConnectionSinks, ContentBlock,
  MessageId,
  RpcId, RpcRequest, RpcResponse, RpcResult, SessionId,
  StreamChunk,
} from '@game-agent/client-connection/client'
export type {} from '@game-agent/api-remote-gateway/client'

// The payload vocabulary of the selected namespaces, re-exported so a Client
// contribution can name what it sends and receives without importing a Host
// package: this assembly is the one place both planes legitimately meet.
// Credential state vocabulary for the credentials namespace (values never ride it).
export type { CredentialInfo } from '@game-agent/credentials/types'
// Redacted namespace vocabulary for the settings namespace (secrets never ride
// it). It travels with its seam, whose `./types` the Client face already reads.
export type {
  SettingsDescribeValue, SettingsNamespaceView, SettingsPathOpView, SettingsSecretView,
} from '@game-agent/settings/types'
// Provider registry and discovery vocabulary for the llm namespace.
export type {
  LlmConfigurableProvider, LlmDiscoveredModel,
  LlmModelDiscoveryRequest, LlmNativeAuth, LlmProviderInfo,
} from '@game-agent/llm/types'
// Reference-discovery result vocabulary for the fileReferences and
// sessionReferenceResolver namespaces.
export type { FileReferenceCandidate } from '@game-agent/file-reference/types'
export type { SessionReferenceMentionCandidate } from '@game-agent/session-reference/types'

// The Remote failure vocabulary, re-exported so business packages keep naming
// this assembly alone. Types only: a value export would make spec imports load
// this module's owner /remote artifacts; specs take RemoteError from
// game-agent-client-test-runtime instead.
export type {
  RemoteErrorCode, RemoteErrorDetailsMap, RemoteFailure, RemoteResult,
} from '@game-agent/typert-protocol'
export type { RemoteHostFacts } from '@game-agent/api-remote-gateway/client'

declare module '@game-agent/kernel' {
  interface Context {
    /** Generated Remote namespaces selected by this Client assembly. */
    remote: ClientRemote
  }
}

/** Required service: the typed Client Remote contribution mount. */
export const inject = ['remote']

/**
 * Mount the Host capabilities explicitly selected for this Client assembly.
 * @param ctx - Client Kernel root carrying the typed API service.
 * @returns disposer after every selected Remote namespace is ready.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const disposers: Array<() => Promise<void>> = []
  try {
    for (const contribution of [
      agentPresetsRemote, commandsRemote, settingsControllerRemote, goalsRemote, llmRemote, scheduleRemote,
      pluginInventoryRemote, mcpManagerRemote, toolResultsRemote, messageFeedbackRemote, sessionFeedbackRemote,
      fileUploadsRemote, sessionReferencesRemote, permissionPresetsRemote, subagentsRemote, sessionRemote,
      sessionStatusRemote, jobRemote, workspaceRemote, workspaceFilesRemote, terminalRemote, userQuestionsRemote,
      webRemote, actionCardsRemote,
    ]) {
      disposers.push(await ctx.remote.$mount(contribution))
    }
  } catch (error) {
    for (const dispose of disposers.reverse()) await dispose()
    throw error
  }
  // Unwound in reverse mount order, so a namespace never outlives one mounted
  // after it.
  return async () => {
    for (const dispose of disposers.reverse()) await dispose()
  }
}
