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
  GameIntent,
  JsonObject,
  JsonValue,
  PlayerText,
  RawGameEvent,
  RawSnapshot,
  TransportAdapter,
  TransportCapabilities,
} from '@game-agent/contracts'
import { isJsonObject, MCP_IDEMPOTENCY_META_KEY } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import { systemClock, type Clock } from '@game-agent/ports'
import { connectMcpSession, type McpConnection, type McpSession, type McpSessionFactory } from './session.ts'

/** Configuration of one MCP-backed game connection. */
export interface McpTransportConfig {
  readonly connection: McpConnection
  /** Agent controlled through this connection. */
  readonly agentId: string
  /** Tool returning the visible state as `{ <view>: { ... } }`. */
  readonly snapshotTool: string
  /** Optional tool returning `{ events: RawGameEvent-like[], cursor }` for `{ cursor }`. */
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
    const channel = asString(item['channel'])
    const text = asString(item['text'])
    return speaker === undefined || channel === undefined || text === undefined ? [] : [{ speaker, channel, text }]
  })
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
      canPauseGameTime: config.canPauseGameTime ?? false,
    }
  }

  async connect(signal?: AbortSignal): Promise<void> {
    this.session ??= await this.openSession(this.config.connection, signal)
  }

  async close(): Promise<void> {
    this.listeners.clear()
    await this.session?.close()
    this.session = undefined
  }

  async listActions(signal?: AbortSignal): Promise<readonly ActionSpec[]> {
    const reserved = new Set([this.config.snapshotTool, this.config.eventsTool, this.config.statusTool].filter((name) => name !== undefined))
    const consuming = new Set(this.config.resourceConsumingTools ?? [])
    const tools = await this.require().listTools(signal)
    const actions = tools.filter((tool) => !reserved.has(tool.name))
    const actionNames = new Set(actions.map((tool) => tool.name))
    const missing = [...consuming].filter((name) => !actionNames.has(name))
    if (missing.length > 0) {
      await this.close()
      throw new GameAgentError('Configured resource-consuming tools are not exposed by the MCP server: ' + missing.join(', '), 'MCP_RESOURCE_TOOL_NOT_FOUND')
    }
    return actions.map((tool) => ({ name: tool.name, description: tool.description, parameters: tool.inputSchema, consumesResources: consuming.has(tool.name) }))
  }

  async send(intent: GameIntent, signal?: AbortSignal): Promise<CommandReceipt> {
    const result = await this.require().callTool(intent.action, intent.args, this.config.callTimeoutMs, signal, { [MCP_IDEMPOTENCY_META_KEY]: intent.idempotencyKey })
    const structured = result.structured as JsonValue | undefined
    if (isJsonObject(structured) && typeof structured['receipt'] === 'string') {
      const kind = structured['receipt']
      if (kind === 'accepted') {
        const correlationId = asString(structured['correlationId'])
        if (correlationId === undefined) throw new GameAgentError(`Tool ${intent.action} accepted without a correlationId`, 'MCP_RECEIPT_INVALID')
        const expectedSettleAt = asNumber(structured['expectedSettleAt'])
        return { kind: 'accepted', correlationId, ...(expectedSettleAt === undefined ? {} : { expectedSettleAt }) }
      }
      if (kind === 'rejected') return { kind: 'rejected', reason: asString(structured['reason']) ?? result.text }
      return { kind: 'completed', outcome: structured['outcome'] ?? null }
    }
    if (result.isError) return { kind: 'rejected', reason: result.text || 'tool reported an error' }
    return { kind: 'completed', outcome: structured ?? result.text }
  }

  async snapshot(agentId: string, signal?: AbortSignal): Promise<RawSnapshot> {
    const result = await this.require().callTool(this.config.snapshotTool, {}, this.config.callTimeoutMs, signal)
    if (result.isError) throw new GameAgentError(`Snapshot tool failed: ${result.text}`, 'MCP_SNAPSHOT_FAILED')
    const structured = result.structured as JsonValue | undefined
    const views: Record<string, JsonObject> = {}
    if (isJsonObject(structured)) {
      for (const [name, view] of Object.entries(structured)) if (isJsonObject(view)) views[name] = view
    } else {
      views['text'] = { content: result.text }
    }
    return { agentId, takenAt: (this.config.clock ?? systemClock).now(), views }
  }

  subscribe(listener: (event: RawGameEvent) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async queryCommand(correlationId: string, signal?: AbortSignal): Promise<CommandStatus> {
    if (this.config.statusTool === undefined) return { kind: 'unknown' }
    const result = await this.require().callTool(this.config.statusTool, { correlationId }, this.config.callTimeoutMs, signal)
    const structured = result.structured as JsonValue | undefined
    if (result.isError || !isJsonObject(structured)) return { kind: 'unknown' }
    switch (structured['status']) {
      case 'pending': {
        const expectedSettleAt = asNumber(structured['expectedSettleAt'])
        return { kind: 'pending', ...(expectedSettleAt === undefined ? {} : { expectedSettleAt }) }
      }
      case 'succeeded':
        return { kind: 'succeeded', outcome: structured['outcome'] ?? null }
      case 'failed':
        return { kind: 'failed', reason: asString(structured['reason']) ?? 'failed' }
      default:
        return { kind: 'unknown' }
    }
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
      const result = await this.require().callTool(this.config.eventsTool, { cursor: previousCursor }, this.config.callTimeoutMs, signal)
      const structured = result.structured as JsonValue | undefined
      if (result.isError || !isJsonObject(structured)) return
      const nextCursor = 'cursor' in structured ? structured['cursor'] ?? null : previousCursor
      const hasMore = structured['hasMore'] === true
      if (hasMore && sameJsonValue(nextCursor, previousCursor)) {
        throw new GameAgentError('The MCP events tool reported more events without advancing its cursor', 'MCP_EVENT_CURSOR_STALLED')
      }
      const events = Array.isArray(structured['events']) ? structured['events'] : []
      for (const item of events) {
        const event = this.toRawEvent(item)
        if (event !== undefined) for (const listener of this.listeners) listener(event)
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
