/**
 * Responsibilities: Adapt the simulated `GameWorld` to the `GameService` port served over MCP.
 * Contracts: Event cursors are numbers issued by the world's per-account logs; any other cursor value restarts at the oldest retained event and reports a gap. The hidden `intel` view is included only when the server is configured to expose it.
 * Constraints: No protocol code; the MCP binding owns tool names and result shapes.
 */
import type { CommandStatus, JsonObject, JsonValue } from '@game-agent/contracts'
import type { GameService, GameServiceEventPage, GameServiceReceipt } from '@game-agent/mcp-game-server'
import type { GameWorld } from '@game-agent/simulated-game'

/** `GameService` over a simulated world. */
export class SimulatedGameService implements GameService {
  private readonly world: GameWorld
  private readonly exposeHiddenView: boolean

  constructor(world: GameWorld, options: { readonly exposeHiddenView?: boolean } = {}) {
    this.world = world
    this.exposeHiddenView = options.exposeHiddenView ?? false
  }

  actions() {
    return this.world.actions()
  }

  execute(accountId: string, action: string, args: JsonObject, idempotencyKey: string | undefined): GameServiceReceipt {
    return this.world.execute(accountId, action, args, idempotencyKey)
  }

  snapshot(accountId: string): Readonly<Record<string, JsonObject>> {
    return this.world.snapshot(accountId, this.exposeHiddenView).views
  }

  readEvents(accountId: string, cursor: JsonValue, limit: number): GameServiceEventPage {
    const position = typeof cursor === 'number' && Number.isInteger(cursor) && cursor >= 0 ? cursor : null
    const page = this.world.readEvents(accountId, position, limit)
    // A cursor that is not a log position cannot be honored; say so instead of silently replaying from the start.
    return { ...page, gap: page.gap || (cursor !== null && position === null) }
  }

  commandStatus(accountId: string, correlationId: string): CommandStatus {
    return this.world.commandStatus(accountId, correlationId)
  }
}
