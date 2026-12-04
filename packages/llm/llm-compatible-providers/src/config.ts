/**
 * Responsibilities: Define and validate the editable compatible-provider profiles.
 * Contracts: The Web form reads the supported protocols and model schema from this entry.
 * Constraints: The configuration stores credential references and plain HTTP(S) endpoint roots.
 */
import type { Volatile } from '@game-agent/kernel'
import { LlmError, RetryPolicySchema, type RetryPolicyConfig } from '@game-agent/llm'
import { catalogModelFields, messagesApiRoot, trimEndpointTrailingSlashes, type MessagesCatalogModel } from '@game-agent/llm-messages'
import z from '@game-agent/schema'

export const PROTOCOLS = ['openai-completions', 'openai-responses', 'anthropic-messages'] as const
export type Protocol = typeof PROTOCOLS[number]

export interface ProviderProfile {
  api: Protocol
  baseURL: string
  displayName?: string
  apiKeyEnv?: string
  models?: readonly MessagesCatalogModel[]
  defaultContextWindow?: number
  maxTokens?: number
  retryPolicy?: RetryPolicyConfig
}

export interface Config {
  providers: Volatile<Record<string, ProviderProfile>>
}

const profile = z.object({
  api: z.union([...PROTOCOLS]).required(),
  baseURL: z.string().required(),
  displayName: z.string().max(128),
  apiKeyEnv: z.string().pattern(/^[A-Za-z_][A-Za-z0-9_]*$/).role('credential-ref'),
  models: z.array(z.object(catalogModelFields)).default([]),
  defaultContextWindow: z.number().step(1).min(1),
  maxTokens: z.number().step(1).min(1),
  retryPolicy: RetryPolicySchema,
})

export const Config = z.object({
  providers: z.dict(profile).default({}).volatile(),
}) as z<Config>

export const ROUTE_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

/** Validate the root before any request or credential lookup. */
export function endpointRoot(value: string): string {
  const url = URL.parse(value)
  if (url === null || (url.protocol !== 'http:' && url.protocol !== 'https:')
    || url.username || url.password || url.href.includes('?') || url.href.includes('#')) {
    throw new LlmError('Provider base URL must be an HTTP(S) root without credentials, a query, or a fragment', 'INVALID_CONFIG')
  }
  return trimEndpointTrailingSlashes(url.href)
}

/** Messages deployments may supply the origin or the versioned API root. */
export function protocolRoot(protocol: Protocol, endpoint: string): string {
  return protocol === 'anthropic-messages' ? messagesApiRoot(endpoint) : endpoint
}
