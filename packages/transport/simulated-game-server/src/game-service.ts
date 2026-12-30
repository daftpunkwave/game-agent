/**
 * Responsibilities: Adapt the simulated `GameWorld` to the `GameService` port served over MCP.
 * Contracts: Cursors identify the service generation, account and log position. Event and command IDs also carry the generation so a reset cannot settle an earlier world's commands.
 * Constraints: No protocol code; the MCP binding owns tool names and result shapes.
 */
import { randomUUID } from 'node:crypto'
import { isJsonObject, type CommandStatus, type JsonObject, type JsonValue } from '@game-agent/contracts'
import type { GameService, GameServiceEventPage, GameServiceReceipt } from '@game-agent/mcp-game-server'
import type { GameWorld } from '@game-agent/simulated-game'

/** `GameService` over a simulated world. */
export class SimulatedGameService implements GameService {
  private readonly generation = randomUUID()
  private readonly world: GameWorld
  private readonly exposeHiddenView: boolean

  constructor(world: GameWorld, options: { readonly exposeHiddenView?: boolean } = {}) {
    this.world = world
    this.world.setIdNamespace(this.generation)
    this.exposeHiddenView = options.exposeHiddenView ?? false
  }

  actions() {
    return this.world.actions()
  }

  execute(accountId: string, action: string, args: JsonObject, idempotencyKey: string | undefined): GameServiceReceipt {
    const receipt = this.world.execute(accountId, action, args, idempotencyKey)
    if (receipt.receipt !== 'accepted') return receipt
    return { ...receipt, correlationId: this.externalId(receipt.correlationId) }
  }

  snapshot(accountId: string): Readonly<Record<string, JsonObject>> {
    return this.world.snapshot(accountId, this.exposeHiddenView).views
  }

  readEvents(accountId: string, cursor: JsonValue, limit: number): GameServiceEventPage {
    const value = isJsonObject(cursor) && cursor['generation'] === this.generation && cursor['accountId'] === accountId
      ? cursor['position'] : null
    const position = typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
    const page = this.world.readEvents(accountId, position, limit)
    return {
      cursor: { generation: this.generation, accountId, position: page.cursor },
      events: page.events.map(({ eventId, correlationId, ...event }) => ({
        ...event, eventId: this.externalId(eventId),
        ...(correlationId === undefined ? {} : { correlationId: this.externalId(correlationId) }),
      })),
      hasMore: page.hasMore,
      gap: page.gap || (cursor !== null && position === null),
    }
  }

  commandStatus(accountId: string, correlationId: string): CommandStatus {
    const prefix = this.generation + ':'
    if (correlationId.startsWith(prefix)) return this.world.commandStatus(accountId, correlationId)
    // A world may have been used before it was mounted in this service. Preserve
    // that in-process compatibility only when the unqualified id is present in
    // this world. New service-owned ids are always namespace-qualified.
    return this.world.commandStatus(accountId, correlationId)
  }

  private externalId(id: string): string {
    return id.startsWith(this.generation + ':') ? id : this.generation + ':' + id
  }
}
