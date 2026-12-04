/**
 * Responsibilities: Register the configured compatible-provider routes and model discovery.
 * Contracts: Settings declare protocols and model catalogs; credentials resolve per request.
 * Constraints: A draft discovery request receives a stored key only for the exact configured endpoint.
 */
import type { ImageAttachmentRef } from '@game-agent/attachment'
import { getOrCreateAnonymousUserId } from '@game-agent/anonymous-user-id'
import { credentialRef, normalizeApiKey, resolveCredentialRef } from '@game-agent/credentials'
import type { Context } from '@game-agent/kernel'
import type {} from '@game-agent/kernel-loader'
import { LlmAdapter, LlmError, resolveImageAttachmentAccess } from '@game-agent/llm'
import type {
  AdapterRegistrationHandle, DirectoryRegistrationHandle, GenerateOptions,
  LlmConfigurableProvider, LlmModelDiscoveryRequest,
} from '@game-agent/llm'
import { catalogModelInfo, MessagesAdapter, requestModelListing, resolveAdapterOptions } from '@game-agent/llm-messages'
import type {} from '@game-agent/settings'
import { deepEqualJson } from '@game-agent/util-values'
import { Config, endpointRoot, protocolRoot, PROTOCOLS, ROUTE_ID, type Protocol, type ProviderProfile } from './config.ts'
import { OpenAiAdapter } from './openai-adapter.ts'

export { Config } from './config.ts'
export const name = 'llm-compatible-providers'
export const inject = ['llm']

const DISCOVERY_TIMEOUT_MS = 15_000

interface Route {
  readonly profile: ProviderProfile
  readonly endpoint?: string
  readonly adapter?: LlmAdapter
  readonly error?: string
}

function protocol(value: string | undefined): Protocol {
  const match = PROTOCOLS.find(protocol => protocol === value)
  if (match === undefined) throw new LlmError('Select a supported API protocol', 'INVALID_CONFIG')
  return match
}

function authHeaders(api: Protocol, raw: string | undefined): Readonly<Record<string, string>> {
  const version = api === 'anthropic-messages' ? { 'anthropic-version': '2023-06-01' } : {}
  if (raw === undefined) return version
  const checked = normalizeApiKey(raw)
  if (!checked.ok) throw new LlmError('The API key is empty or contains invalid header characters', 'INVALID_CREDENTIAL')
  return api === 'anthropic-messages'
    ? { ...version, 'x-api-key': checked.value }
    : { authorization: 'Bearer ' + checked.value }
}

/** Stable registry identity spanning the three independently resolved wire adapters. */
class CompatibleRoutes extends LlmAdapter {
  routes = new Map<string, Route>()

  private adapter(provider: string): LlmAdapter {
    const adapter = this.routes.get(provider)?.adapter
    if (adapter === undefined) throw new LlmError('The requested compatible provider is unavailable', 'NO_ADAPTER')
    return adapter
  }

  override providerInfo(id: string) { return { id, name: this.routes.get(id)?.profile.displayName || id } }
  override providerRetryPolicy(provider: string) { return this.adapter(provider).providerRetryPolicy(provider) }
  override listModels(provider: string) { return this.adapter(provider).listModels(provider) }
  override resolveModel(provider: string, model: string, signal?: AbortSignal) {
    return this.adapter(provider).resolveModel(provider, model, signal)
  }
  override imageRequestPricing(provider: string, model: string) { return this.adapter(provider).imageRequestPricing(provider, model) }
  override imageRequestTarget(provider: string, model: string, image: ImageAttachmentRef) {
    return this.adapter(provider).imageRequestTarget(provider, model, image)
  }
  override prepareCall(provider: string, model: string, signal?: AbortSignal) {
    return this.adapter(provider).prepareCall(provider, model, signal)
  }
  override stream(options: GenerateOptions) { return this.adapter(options.provider).stream(options) }
}

/** Compose this provider family under its own settings namespace. */
export function apply(ctx: Context, config: Config): void {
  const ns = ctx.fiber.entry?.options.id ?? name
  ctx.inject(['settings'], child => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })
  const adapter = new CompatibleRoutes()
  let directory: DirectoryRegistrationHandle | undefined
  let registered: AdapterRegistrationHandle | undefined
  let userId: ReturnType<typeof getOrCreateAnonymousUserId> | undefined
  const attachments = () => ctx.get('attachments')
  const getKey = async (reference: string | undefined): Promise<string | undefined> => {
    if (reference === undefined) return
    const key = await resolveCredentialRef(ctx, credentialRef(reference))
    if (key === undefined) throw new LlmError('The configured provider API key is missing', 'MISSING_CREDENTIAL')
    return key
  }
  const createRoute = (id: string, profile: ProviderProfile): Route => {
    try {
      const endpoint = endpointRoot(profile.baseURL)
      const api = protocol(profile.api)
      const credentials = async () => authHeaders(api, await getKey(profile.apiKeyEnv))
      switch (api) {
        case 'openai-completions':
        case 'openai-responses':
          return { profile, endpoint, adapter: new OpenAiAdapter(profile, api, endpoint, credentials, attachments) }
        case 'anthropic-messages':
          break
      }
      const connection = resolveAdapterOptions({
        baseURL: endpoint,
        ...profile.models === undefined ? {} : { models: [...profile.models] },
        ...profile.defaultContextWindow === undefined ? {} : { defaultContextWindow: profile.defaultContextWindow },
        ...profile.maxTokens === undefined ? {} : { maxTokens: profile.maxTokens },
        ...profile.retryPolicy === undefined ? {} : { retryPolicy: profile.retryPolicy },
      })
      return { profile, endpoint, adapter: new MessagesAdapter({
        options: () => connection,
        resolveAuth: async () => ({ headers: await credentials() }),
        resolveUserId: () => userId ??= getOrCreateAnonymousUserId(),
        resolveAttachments: attachments,
        resolveImageAccess: (store, ref) => resolveImageAttachmentAccess(store, () => undefined, ref),
        prepareExtensions: () => Promise.resolve({ fields: {}, accept: () => Promise.resolve() }),
        discoverModels: async () => {
          await credentials()
          return connection.models.map(model => catalogModelInfo(id, model))
        },
      }) }
    } catch (error) {
      return { profile, error: error instanceof LlmError ? error.message : 'The provider configuration is invalid.' }
    }
  }

  const refresh = (): void => {
    const previous = adapter.routes
    const taken = new Set([...ctx.llm.listProviders().map(row => row.id), ...ctx.llm.listConfigurableProviders().map(row => row.provider)]
      .filter(id => !previous.has(id)))
    const next = new Map<string, Route>()
    const entries: LlmConfigurableProvider[] = []
    const providers: string[] = []
    for (const [id, { models, retryPolicy, ...settings }] of Object.entries(config.providers.get())) {
      if (!ROUTE_ID.test(id) || taken.has(id)) {
        ctx.logger.warn('Cannot register compatible provider with unavailable id ' + id)
        continue
      }
      const profile: ProviderProfile = {
        ...settings,
        ...models === undefined ? {} : { models: models.map(({ inputModalities, ...model }) => ({
          ...model, ...inputModalities === undefined ? {} : { inputModalities: [...inputModalities] },
        })) },
      }
      if (retryPolicy?.mode === 'normal') {
        const { retryableCodes, ...policy } = retryPolicy
        profile.retryPolicy = { ...policy, ...retryableCodes === undefined ? {} : { retryableCodes: [...retryableCodes] } }
      } else if (retryPolicy !== undefined) {
        profile.retryPolicy = retryPolicy
      }
      const held = previous.get(id)
      const route = held !== undefined && deepEqualJson(held.profile, profile) ? held : createRoute(id, profile)
      next.set(id, route)
      if (route.adapter !== undefined) providers.push(id)
      entries.push({
        provider: id, displayName: profile.displayName || id, settingsNs: ns, settingsPath: ['providers', id], declared: true,
        ...route.error === undefined ? {} : { error: route.error },
      })
    }
    adapter.routes = next
    if (registered !== undefined) registered.replace(providers)
    else if (providers.length > 0) registered = ctx.llm.registerAdapter(providers, adapter)
    if (directory !== undefined) directory.replace(entries)
    else if (entries.length > 0) directory = ctx.llm.registerConfigurableProviders(entries)
  }
  refresh()
  ctx.on('loader/volatile-update', refresh)

  ctx.llm.registerModelDiscovery(ns, async (draft: LlmModelDiscoveryRequest, signal?: AbortSignal) => {
    const saved = draft.provider === undefined ? undefined : adapter.routes.get(draft.provider)
    const api = protocol(draft.api ?? saved?.profile.api)
    const endpoint = endpointRoot(draft.baseURL ?? saved?.endpoint ?? '')
    const sameEndpoint = saved?.endpoint === endpoint && saved.profile.api === api
    const key = draft.apiKey ?? await getKey(sameEndpoint ? saved.profile.apiKeyEnv : undefined)
    const timeout = AbortSignal.timeout(DISCOVERY_TIMEOUT_MS)
    const operation = signal === undefined ? timeout : AbortSignal.any([signal, timeout])
    const listing = await requestModelListing(protocolRoot(api, endpoint) + '/models', authHeaders(api, key), operation)
    return listing.entries.map(({ id, name }) => ({ id, ...name === undefined ? {} : { name } }))
  })
}
