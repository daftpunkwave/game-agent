/**
 * Responsibilities: Serve a `GameService` to one authenticated account over MCP: list its actions as tools plus the reserved snapshot, events, and status tools, and map every call to the service.
 * Contracts: Tool results carry text and structured content in the game-agent MCP convention: action receipts, full or patch snapshots, events with a cursor and gap flag, and command statuses. The idempotency key is read from the call's `_meta["game-agent/idempotencyKey"]` when the client sends one. The handler never authenticates; the caller passes the account id it authenticated.
 * Constraints: This file is the only place that imports the MCP server SDK, so SDK types never reach the service or the HTTP layer. Stateless per request: every HTTP request gets a fresh MCP server instance, so reconnecting clients need no server-side session.
 */
import { Server, createMcpHandler, type McpHttpHandler } from '@modelcontextprotocol/server'
import { isJsonObject, isResourceOwnerLease, MCP_ACTION_META_KEY, MCP_DISPATCH_FENCE_META_KEY, MCP_IDEMPOTENCY_META_KEY, type ActionSpec, type CommandStatus, type JsonObject, type JsonValue, type ResourceOwnerLease } from '@game-agent/contracts'
import type { GameService } from './game-service.ts'

/** Names of the reserved tools; they must match the agent's transport configuration. */
export interface ReservedToolNames {
  readonly snapshot: string
  readonly events: string
  readonly status: string
}

export const DEFAULT_RESERVED_TOOLS: ReservedToolNames = { snapshot: 'get_state', events: 'poll_events', status: 'command_status' }

/** `_meta` key carrying an idempotency key on `tools/call`. */
export const IDEMPOTENCY_META_KEY = MCP_IDEMPOTENCY_META_KEY

/** Settings of the MCP binding. */
export interface McpGameHandlerOptions {
  readonly service: GameService
  readonly serverName: string
  readonly serverVersion: string
  readonly reservedTools?: ReservedToolNames
  /** Most events returned by one events call. */
  readonly maxEventsPerPoll?: number
  /** Reports errors the binding absorbs (for example a service that throws); never alters a response. */
  readonly onError?: (error: Error) => void
}

/** Serve one HTTP request for an authenticated account. */
export interface McpGameHandler {
  handle(request: Request, accountId: string): Promise<Response>
  close(): Promise<void>
}

const DEFAULT_MAX_EVENTS = 100

type ToolResult = { content: { type: 'text'; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean }

function result(structured: Record<string, unknown>): ToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(structured) }], structuredContent: structured }
}

function errorResult(message: string): ToolResult {
  return { content: [{ type: 'text', text: message }], isError: true }
}

function statusResult(accountId: string, status: CommandStatus): JsonObject {
  switch (status.kind) {
    case 'pending':
      return { accountId, status: 'pending', ...(status.expectedSettleAt === undefined ? {} : { expectedSettleAt: status.expectedSettleAt }) }
    case 'succeeded':
      return { accountId, status: 'succeeded', outcome: status.outcome }
    case 'failed':
      return { accountId, status: 'failed', reason: status.reason }
    case 'unknown':
      return { accountId, status: 'unknown' }
  }
}

/** Tool as listed to clients; `inputSchema` is an object schema. */
interface ListedTool {
  name: string
  description: string
  inputSchema: { type: 'object'; [key: string]: JsonValue }
  _meta?: Record<string, unknown>
}

function reservedSpecs(names: ReservedToolNames): ListedTool[] {
  return [
    { name: names.snapshot, description: 'Read visible screens as a view map or a full or patch snapshot with mode, views, and optional patch removals.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
    {
      name: names.events,
      description: 'Read events after a cursor. Send the cursor from the previous result, or null to start. The same cursor returns the same events again, so a reconnecting client loses nothing still retained; gap=true means events were dropped.',
      inputSchema: { type: 'object', properties: { cursor: {} }, additionalProperties: false },
    },
    {
      name: names.status,
      description: 'Query an accepted command by correlation id: pending, succeeded, failed, or unknown.',
      inputSchema: { type: 'object', properties: { correlationId: { type: 'string' } }, required: ['correlationId'], additionalProperties: false },
    },
  ]
}

function toolSpec(action: ActionSpec): ListedTool {
  const tool: ListedTool = { name: action.name, description: action.description, inputSchema: action.parameters as unknown as ListedTool['inputSchema'] }
  if (action.semantics !== undefined) {
    tool._meta = {
      [MCP_ACTION_META_KEY]: {
        semantics: action.semantics,
        consumesResources: action.consumesResources,
        ...(action.tags === undefined ? {} : { tags: action.tags }),
      },
    }
  }
  return tool
}

/** Create the MCP binding of a game service. */
export function createMcpGameHandler(options: McpGameHandlerOptions): McpGameHandler {
  const names = options.reservedTools ?? DEFAULT_RESERVED_TOOLS
  const reserved = new Set([names.snapshot, names.events, names.status])
  const maxEvents = options.maxEventsPerPoll ?? DEFAULT_MAX_EVENTS
  const { service } = options

  const callTool = async (accountId: string, name: string, args: JsonObject, meta: unknown): Promise<ToolResult> => {
    if (name === names.snapshot) return result({ ...(await service.snapshot(accountId)), accountId })
    if (name === names.events) {
      const page = await service.readEvents(accountId, args['cursor'] ?? null, maxEvents)
      return result({ accountId, cursor: page.cursor, events: page.events.map((event) => ({ ...event, accountId }) as unknown as JsonObject), hasMore: page.hasMore, gap: page.gap })
    }
    if (name === names.status) {
      const correlationId = args['correlationId']
      if (typeof correlationId !== 'string') return errorResult('correlationId must be a string')
      return result(statusResult(accountId, await service.commandStatus(accountId, correlationId)))
    }
    const key = isJsonObject(meta) ? meta[IDEMPOTENCY_META_KEY] : undefined
    const rawFence = isJsonObject(meta) ? meta[MCP_DISPATCH_FENCE_META_KEY] : undefined
    if (rawFence !== undefined && !isResourceOwnerLease(rawFence)) return errorResult('dispatch fence is invalid')
    const fence = rawFence === undefined ? undefined : rawFence as ResourceOwnerLease
    const receipt = await service.execute(accountId, name, args, typeof key === 'string' && key !== '' ? key : undefined, fence)
    if (!['accepted', 'completed', 'rejected'].includes(receipt.receipt)) throw new Error('Invalid game service receipt')
    return result({ ...receipt, accountId } as JsonObject)
  }

  const mcp: McpHttpHandler = createMcpHandler((ctx) => {
    const accountId = ctx.authInfo?.clientId
    const server = new Server({ name: options.serverName, version: options.serverVersion }, { capabilities: { tools: {} } })
    server.setRequestHandler('tools/list', async () => {
      if (accountId === undefined) return { tools: [] }
      const actions = (await service.actions(accountId)).filter((action) => !reserved.has(action.name))
      return { tools: [...reservedSpecs(names), ...actions.map(toolSpec)] }
    })
    server.setRequestHandler('tools/call', async (request) => {
      if (accountId === undefined) return errorResult('the request is not bound to an account')
      const args = isJsonObject(request.params.arguments as JsonValue) ? (request.params.arguments as JsonObject) : {}
      try {
        return await callTool(accountId, request.params.name, args, request.params._meta)
      } catch (error) {
        const failure = error instanceof Error ? error : new Error(String(error))
        options.onError?.(failure)
        if (reserved.has(request.params.name)) return errorResult('the game could not complete this read')
        // The game may have applied the command before failing to return its receipt.
        return {
          ...errorResult('the game could not confirm this command'),
          structuredContent: { accountId, receipt: 'in-doubt' },
        }
      }
    })
    return server
  }, { ...(options.onError === undefined ? {} : { onerror: options.onError }) })

  return {
    // The SDK passes `authInfo` through to the factory unchanged; the authenticated account travels as its client id.
    handle: (request, accountId) => mcp.fetch(request, { authInfo: { token: '', clientId: accountId, scopes: [] } }),
    close: () => mcp.close(),
  }
}
