/**
 * Responsibilities: Implement the `TransportAdapter` port on top of an MCP session, for games and game-server bridges that expose MCP tools.
 * Contracts: Every listed tool except the reserved snapshot, events, and status tools becomes an action. Receipts follow the structured-content convention
 *   `{ receipt: 'accepted' | 'rejected' | 'completed', correlationId?, expectedSettleAt?, reason?, outcome? }`; without it, success text is a completed outcome.
 * Constraints: MCP is one access protocol among several. Event delivery is optional and pull-based through `eventsTool`; polls are coalesced and commands are never retried.
 */
import type {
  ActionSpec,
  CommandReceipt,
  CommandStatus,
  EventCheckpoint,
  GameIntent,
  JsonObject,
  JsonValue,
  PlayerText,
  RawGameEvent,
  RawSnapshot,
  TransportAdapter,
  TransportCapabilities,
} from '@game-agent/contracts'
import { isJsonObject, MCP_ACTION_META_KEY, MCP_DISPATCH_FENCE_META_KEY, MCP_IDEMPOTENCY_META_KEY, parseActionMetadata } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import { systemClock, type Clock } from '@game-agent/ports'
import { connectMcpSession, type McpConnection, type McpSession, type McpSessionFactory } from './session.ts'

/** Configuration of one MCP-backed game connection. */
export interface McpTransportConfig {
  readonly connection: McpConnection
  /** Agent controlled through this connection. */
  readonly agentId: string
  /** Tool returning a view map or an explicit `{ mode, views, removed? }` snapshot. */
  readonly snapshotTool: string
  /** Optional tool returning `{ events, cursor, hasMore?, gap? }` for `{ cursor }`. */
  readonly eventsTool?: string
  /** Optional tool returning a command status for `{ correlationId }`. */
  readonly statusTool?: string
  /** Tools that spend resources; duplicates of these must never be retried blindly. */
  readonly resourceConsumingTools?: readonly string[]
  /** Whether the server deduplicates commands carrying their idempotency key. */
  readonly honorsIdempotencyKey?: boolean
  /** Maximum event pages to read in one poll; defaults to 10. */
  readonly maxPagesPerPoll?: number
  readonly callTimeoutMs: number
  /** Whether the game pauses its clock while the agent thinks (true for some local mods). */
  readonly canPauseGameTime?: boolean
  /** Set only when the MCP game service enforces the dispatch fence with authoritative owner state. */
  readonly supportsDispatchFence?: boolean
  /** Time source for snapshot and fallback event timestamps. */
  readonly clock?: Clock
}

function asString(value: JsonValue | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function asNumber(value: JsonValue | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function sameJsonValue(left: JsonValue, right: JsonValue): boolean {
  if (left === right) return true
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
    return left.every((value, index) => sameJsonValue(value, right[index]!))
  }
  if (isJsonObject(left) || isJsonObject(right)) {
    if (!isJsonObject(left) || !isJsonObject(right)) return false
    const keys = Object.keys(left)
    return keys.length === Object.keys(right).length && keys.every((key) => Object.hasOwn(right, key) && sameJsonValue(left[key]!, right[key]!))
  }
  return false
}

function asPlayerText(value: JsonValue | undefined): readonly PlayerText[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.flatMap((item) => {
    if (!isJsonObject(item)) return []
    const speaker = asString(item['speaker'])
    const speakerRef = asString(item['speakerRef'])
    const channel = asString(item['channel'])
    const text = asString(item['text'])
    if (speaker === undefined || channel === undefined || text === undefined) return []
    return [{ speaker, channel, text, ...(speakerRef?.trim() ? { speakerRef } : {}) }]
  })
}

function snapshotContent(data: JsonObject): Pick<RawSnapshot, 'mode' | 'views' | 'removed'> {
  const mode = data['mode']
  const views: Record<string, JsonObject> = {}
  // Legacy view maps may include a view named "mode".
  if (mode === undefined || isJsonObject(mode)) {
    for (const [name, view] of Object.entries(data)) if (isJsonObject(view)) views[name] = view
    return { views }
  }
  const supplied = data['views']
  if ((mode !== 'full' && mode !== 'patch') || !isJsonObject(supplied)) {
    throw new GameAgentError('Invalid MCP snapshot mode or views', 'MCP_SNAPSHOT_INVALID')
  }
  for (const [name, view] of Object.entries(supplied)) {
    if (!isJsonObject(view)) throw new GameAgentError('Invalid MCP snapshot view', 'MCP_SNAPSHOT_INVALID')
    views[name] = view
  }
  const removed = data['removed']
  if (removed === undefined) return { mode, views }
  if (mode !== 'patch' || !Array.isArray(removed)) {
    throw new GameAgentError('Invalid MCP snapshot removals', 'MCP_SNAPSHOT_INVALID')
  }
  return {
    mode,
    views,
    removed: removed.map((item) => {
      if (!isJsonObject(item) || typeof item['view'] !== 'string' || typeof item['field'] !== 'string') {
        throw new GameAgentError('Invalid MCP snapshot field removal', 'MCP_SNAPSHOT_INVALID')
      }
      return { view: item['view'], field: item['field'] }
    }),
  }
}

const DEFAULT_MAX_PAGES_PER_POLL = 10

/** Transport adapter speaking MCP. */
export class McpTransportAdapter implements TransportAdapter {
  readonly name = 'mcp'
  readonly capabilities: TransportCapabilities
  private readonly config: McpTransportConfig
  private readonly openSession: McpSessionFactory
  private session: McpSession | undefined
  private readonly listeners = new Set<(event: RawGameEvent) => void>()
  private eventCursor: JsonValue = null
  private eventGap = false
  private pendingEvents = false
  private pollInFlight: Promise<void> | undefined

  constructor(config: McpTransportConfig, connect: McpSessionFactory = connectMcpSession) {
    const maxPagesPerPoll = config.maxPagesPerPoll ?? DEFAULT_MAX_PAGES_PER_POLL
    if (!Number.isInteger(maxPagesPerPoll) || maxPagesPerPoll < 1) {
      throw new GameAgentError('maxPagesPerPoll must be a positive integer', 'MCP_CONFIG_INVALID')
    }
    this.config = config
    this.openSession = connect
    this.capabilities = {
      honorsIdempotencyKey: config.honorsIdempotencyKey ?? false,
      deliversEvents: config.eventsTool !== undefined,
      canQueryCommand: config.statusTool !== undefined,
      canPauseGameTime: config.canPauseGameTime ?? false,
      supportsDispatchFence: config.supportsDispatchFence ?? false,
    }
  }

  async connect(signal?: AbortSignal): Promise<void> {
    this.session ??= await this.openSession(this.config.connection, signal)
  }

  async close(): Promise<void> {
    this.listeners.clear()
    const session = this.session
    this.session = undefined
    await session?.close()
  }

  /** Drop a broken MCP session while retaining subscriptions and the recovery cursor. */
  private async resetSession(expected: McpSession): Promise<void> {
    if (this.session !== expected) return
    this.session = undefined
    try {
      await expected.close()
    } catch {
      // The transport is already unusable. The next runtime step will establish a new session.
    }
  }

  private async call<T>(signal: AbortSignal | undefined, operation: (session: McpSession) => Promise<T>): Promise<T> {
    const session = this.require()
    try {
      return await operation(session)
    } catch (error) {
      if (!signal?.aborted) await this.resetSession(session)
      throw error
    }
  }

  async listActions(signal?: AbortSignal): Promise<readonly ActionSpec[]> {
    const reserved = new Set([this.config.snapshotTool, this.config.eventsTool, this.config.statusTool].filter((name) => name !== undefined))
    const consuming = new Set(this.config.resourceConsumingTools ?? [])
    const tools = await this.call(signal, session => session.listTools(signal))
    const actions = tools.filter((tool) => !reserved.has(tool.name))
    const actionNames = new Set(actions.map((tool) => tool.name))
    const missing = [...consuming].filter((name) => !actionNames.has(name))
    try {
      if (missing.length > 0) {
        throw new GameAgentError('Configured resource-consuming tools are not exposed by the MCP server: ' + missing.join(', '), 'MCP_RESOURCE_TOOL_NOT_FOUND')
      }
      return actions.map((tool) => {
        const metadata = tool.meta !== undefined && Object.hasOwn(tool.meta, MCP_ACTION_META_KEY)
          ? parseActionMetadata(tool.meta[MCP_ACTION_META_KEY])
          : undefined
        return {
          name: tool.name,
          description: tool.description,
          parameters: tool.inputSchema,
          consumesResources: consuming.has(tool.name) || metadata?.consumesResources === true,
          ...(metadata === undefined ? {} : { semantics: metadata.semantics }),
          ...(metadata?.tags === undefined ? {} : { tags: metadata.tags }),
        }
      })
    } catch (error) {
      await this.close()
      throw error
    }
  }

  async send(intent: GameIntent, signal?: AbortSignal): Promise<CommandReceipt> {
    const result = await this.call(signal, session => session.callTool(intent.action, intent.args, this.config.callTimeoutMs, signal, {
      [MCP_IDEMPOTENCY_META_KEY]: intent.idempotencyKey,
      ...(intent.dispatchFence === undefined ? {} : { [MCP_DISPATCH_FENCE_META_KEY]: intent.dispatchFence as unknown as JsonObject }),
    }))
    const structured = result.structured as JsonValue | undefined
    if (isJsonObject(structured) && Object.hasOwn(structured, 'receipt')) {
      const kind = structured['receipt']
      if (kind === 'rejected') return { kind: 'rejected', reason: asString(structured['reason']) ?? result.text }
      if (result.isError && kind === 'in-doubt') throw new GameAgentError('MCP command outcome is uncertain', 'MCP_COMMAND_UNCERTAIN')
      if (result.isError || (kind !== 'accepted' && kind !== 'completed')) {
        throw new GameAgentError(`Tool ${intent.action} returned an invalid or conflicting receipt`, 'MCP_RECEIPT_INVALID')
      }
      if (kind === 'accepted') {
        const correlationId = asString(structured['correlationId'])
        if (!correlationId?.trim()) throw new GameAgentError(`Tool ${intent.action} accepted without a correlationId`, 'MCP_RECEIPT_INVALID')
        const expectedSettleAt = asNumber(structured['expectedSettleAt'])
        return { kind: 'accepted', correlationId, ...(expectedSettleAt === undefined ? {} : { expectedSettleAt }) }
      }
      return { kind: 'completed', outcome: structured['outcome'] ?? null }
    }
    if (result.isError) return { kind: 'rejected', reason: result.text || 'tool reported an error' }
    return { kind: 'completed', outcome: structured ?? result.text }
  }

  async snapshot(agentId: string, signal?: AbortSignal): Promise<RawSnapshot> {
    const result = await this.call(signal, session => session.callTool(this.config.snapshotTool, {}, this.config.callTimeoutMs, signal))
    if (result.isError) throw new GameAgentError('MCP snapshot tool failed', 'MCP_SNAPSHOT_FAILED')
    const data = isJsonObject(result.structured) ? snapshotContent(result.structured) : { views: { text: { content: result.text } } }
    return { agentId, takenAt: (this.config.clock ?? systemClock).now(), ...data }
  }

  subscribe(listener: (event: RawGameEvent) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async queryCommand(correlationId: string, signal?: AbortSignal): Promise<CommandStatus> {
    if (this.config.statusTool === undefined) return { kind: 'unknown' }
    const result = await this.call(signal, session => session.callTool(this.config.statusTool!, { correlationId }, this.config.callTimeoutMs, signal))
    const structured = result.structured as JsonValue | undefined
    if (result.isError) throw new GameAgentError('MCP command status query failed', 'MCP_STATUS_FAILED')
    if (!isJsonObject(structured)) throw new GameAgentError('Invalid MCP command status', 'MCP_STATUS_INVALID')
    switch (structured['status']) {
      case 'pending': {
        const expectedSettleAt = asNumber(structured['expectedSettleAt'])
        return { kind: 'pending', ...(expectedSettleAt === undefined ? {} : { expectedSettleAt }) }
      }
      case 'succeeded':
        return { kind: 'succeeded', outcome: structured['outcome'] ?? null }
      case 'failed':
        return { kind: 'failed', reason: asString(structured['reason']) ?? 'failed' }
      case 'unknown':
        return { kind: 'unknown' }
      default:
        throw new GameAgentError('Invalid MCP command status', 'MCP_STATUS_INVALID')
    }
  }

  exportEventCheckpoint(): EventCheckpoint {
    return { cursor: structuredClone(this.eventCursor), gap: this.eventGap }
  }

  restoreEventCheckpoint(state: EventCheckpoint): void {
    if (this.pollInFlight !== undefined) {
      throw new GameAgentError('Cannot restore an MCP event cursor during a poll', 'MCP_POLL_IN_FLIGHT')
    }
    if (!isJsonObject(state) || state.cursor === undefined || typeof state.gap !== 'boolean') {
      throw new GameAgentError('Invalid MCP event checkpoint', 'MCP_EVENT_CHECKPOINT_INVALID')
    }
    this.eventCursor = structuredClone(state.cursor)
    this.eventGap = state.gap
    this.pendingEvents = false
  }

  acknowledgeEventGap(): void {
    this.eventGap = false
  }

  async poll(signal?: AbortSignal): Promise<void> {
    if (this.pollInFlight !== undefined) {
      await this.pollInFlight
      return
    }
    const currentPoll = this.pollPages(signal)
    this.pollInFlight = currentPoll
    try {
      await currentPoll
    } finally {
      if (this.pollInFlight === currentPoll) this.pollInFlight = undefined
    }
  }

  private async pollPages(signal?: AbortSignal): Promise<void> {
    this.pendingEvents = false
    if (this.config.eventsTool === undefined || this.listeners.size === 0) return
    const maxPagesPerPoll = this.config.maxPagesPerPoll ?? DEFAULT_MAX_PAGES_PER_POLL
    for (let pageIndex = 0; pageIndex < maxPagesPerPoll; pageIndex += 1) {
      const previousCursor = this.eventCursor
      const session = this.require()
      const result = await this.call(signal, current => current.callTool(this.config.eventsTool!, { cursor: previousCursor }, this.config.callTimeoutMs, signal))
      signal?.throwIfAborted()
      if (session !== this.session || this.listeners.size === 0) return
      if (result.isError) throw new GameAgentError('MCP event poll failed', 'MCP_EVENT_POLL_FAILED')
      const structured = result.structured
      if (isJsonObject(structured) && structured['gap'] === true) this.eventGap = true
      if (!isJsonObject(structured) || !Array.isArray(structured['events'])
          || ('gap' in structured && typeof structured['gap'] !== 'boolean')
          || (structured['gap'] === true && !Object.hasOwn(structured, 'cursor'))
          || ('hasMore' in structured && typeof structured['hasMore'] !== 'boolean')) {
        throw new GameAgentError('Invalid MCP event page', 'MCP_EVENT_PAGE_INVALID')
      }
      const nextCursor = 'cursor' in structured ? structured['cursor'] ?? null : previousCursor
      const hasMore = structured['hasMore'] === true
      if (hasMore && sameJsonValue(nextCursor, previousCursor)) {
        throw new GameAgentError('The MCP events tool reported more events without advancing its cursor', 'MCP_EVENT_CURSOR_STALLED')
      }
      for (const item of structured['events']) {
        const event = this.toRawEvent(item)
        if (event === undefined) {
          this.eventGap = true
          continue
        }
        for (const listener of this.listeners) listener(event)
      }
      if ('cursor' in structured) this.eventCursor = nextCursor
      if (!hasMore) return
      if (pageIndex === maxPagesPerPoll - 1) {
        this.pendingEvents = true
        return
      }
    }
  }

  hasPendingEvents(): boolean {
    return this.pendingEvents
  }

  private toRawEvent(item: JsonValue): RawGameEvent | undefined {
    if (!isJsonObject(item)) return undefined
    const eventId = asString(item['eventId'])
    const type = asString(item['type'])
    if (eventId === undefined || type === undefined) return undefined
    const correlationId = asString(item['correlationId'])
    const settlement = item['settlement'] === 'succeeded' || item['settlement'] === 'failed' ? item['settlement'] : undefined
    const playerText = asPlayerText(item['playerText'])
    return {
      eventId,
      agentId: this.config.agentId,
      type,
      occurredAt: asNumber(item['occurredAt']) ?? (this.config.clock ?? systemClock).now(),
      fields: isJsonObject(item['fields']) ? item['fields'] : {},
      ...(correlationId === undefined ? {} : { correlationId }),
      ...(settlement === undefined ? {} : { settlement }),
      ...(playerText === undefined ? {} : { playerText }),
    }
  }

  private require(): McpSession {
    if (this.session === undefined) throw new GameAgentError('MCP transport is not connected', 'MCP_NOT_CONNECTED')
    return this.session
  }
}
