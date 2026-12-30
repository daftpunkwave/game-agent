/**
 * Responsibilities: Enforce per-agent action quotas and optional daily and cumulative currency budgets.
 * Contracts: A reservation counts immediately and may be returned once to its original day before dispatch.
 * Constraints: Time comes from the injected Clock; usage for past days is discarded on access.
 */
import { isJsonObject, type ActionSpec } from '@game-agent/contracts'
import type { Clock } from '@game-agent/ports'

const DAY_MS = 86_400_000

/** Daily limits for one agent. */
export interface QuotaPolicy {
  readonly dailyTotal?: number
  readonly dailyPerAction?: Readonly<Record<string, number>>
  /** Every matching group must have capacity. An action may belong to multiple groups. */
  readonly dailyGroups?: readonly { readonly actions: readonly string[]; readonly limit: number }[]
  /** Minutes added to UTC before computing the day boundary (480 = UTC+8 midnight). */
  readonly dayOffsetMinutes?: number
  /** Charge declared costs in this currency only. */
  readonly spending?: { readonly currency: string; readonly dailyLimit: number; readonly totalLimit: number }
}

/** Outcome of a quota check. */
export type QuotaDecision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly scope: 'total' | 'action' | 'group' | 'daily-spending' | 'total-spending'; readonly limit: number; readonly used: number }

/** Portable counters. Amounts use the same units as the catalog's declared costs. */
export interface QuotaCheckpoint {
  readonly dayOffsetMinutes: number
  readonly currency?: string
  readonly agents: readonly {
    readonly agentId: string
    readonly day: number
    readonly perAction: readonly (readonly [string, number])[]
    readonly spentToday: number
    readonly spentTotal: number
  }[]
}

interface DayUsage {
  day: number
  total: number
  perAction: Map<string, number>
  spentToday: number
  lifetime: { spent: number }
}

function actionName(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && value.trim() === value
}

/** Each exact catalog name contributes at most once to a group's usage. */
export function isQuotaActionList(value: unknown): value is readonly string[] {
  if (!Array.isArray(value) || value.length === 0) return false
  const seen = new Set<string>()
  for (const action of value) {
    if (!actionName(action) || seen.has(action)) return false
    seen.add(action)
  }
  return true
}

/** Validate limits before opening a game connection or allocating counters. */
export function validateQuotaPolicy(value: unknown): asserts value is QuotaPolicy {
  if (!isJsonObject(value)) throw new TypeError('quota must be an object')
  const { dailyTotal, dailyPerAction, dailyGroups, dayOffsetMinutes, spending } = value
  const count = (limit: unknown) => typeof limit === 'number' && Number.isSafeInteger(limit) && limit >= 0
  if (dailyTotal !== undefined && !count(dailyTotal)) throw new TypeError('Invalid quota.dailyTotal')
  if (dailyPerAction !== undefined && (!isJsonObject(dailyPerAction) ||
      Object.entries(dailyPerAction).some(([name, limit]) => !actionName(name) || !count(limit)))) {
    throw new TypeError('Invalid quota.dailyPerAction')
  }
  if (dailyGroups !== undefined) {
    if (!Array.isArray(dailyGroups)) throw new TypeError('Invalid quota.dailyGroups')
    for (const [index, group] of dailyGroups.entries()) {
      if (!isJsonObject(group) || Object.keys(group).some(key => key !== 'actions' && key !== 'limit') ||
          !isQuotaActionList(group['actions']) || !count(group['limit'])) {
        throw new TypeError(`Invalid quota.dailyGroups[${index}]`)
      }
    }
  }
  if (dayOffsetMinutes !== undefined && !Number.isSafeInteger(dayOffsetMinutes)) throw new TypeError('Invalid quota.dayOffsetMinutes')
  const amount = (limit: unknown) => typeof limit === 'number' && Number.isFinite(limit) && limit >= 0
  if (spending !== undefined && (!isJsonObject(spending) || typeof spending['currency'] !== 'string' ||
      !spending['currency'].trim() || !amount(spending['dailyLimit']) || !amount(spending['totalLimit']))) {
    throw new TypeError('Invalid quota.spending limits')
  }
}

/** Daily quota tracker for any number of agents. */
export class QuotaLimiter {
  private readonly usage = new Map<string, DayUsage>()
  private readonly unsent = new Set<{ agentId: string; usage: DayUsage; action: string; amount: number }>()
  private readonly policy: QuotaPolicy
  private readonly clock: Clock

  constructor(policy: QuotaPolicy, clock: Clock) {
    validateQuotaPolicy(policy)
    this.policy = structuredClone(policy)
    this.clock = clock
  }

  /** Undeclared costs for a consuming action cannot be admitted under an active spending policy. */
  charge(spec: ActionSpec): number | undefined {
    const spending = this.policy.spending
    if (spending === undefined) return 0
    const costs = spec.semantics?.costs
    if (costs === undefined) return spec.consumesResources ? undefined : 0
    let amount = 0
    for (const cost of costs) {
      if (cost.resource !== spending.currency) continue
      if (!Number.isFinite(cost.amount) || cost.amount < 0) return undefined
      amount += cost.amount
    }
    return Number.isFinite(amount) ? amount : undefined
  }

  /** Exclude commands still waiting in jitter. Write-ahead commands count as sent. */
  checkpoint(): QuotaCheckpoint {
    const rows = new Map([...this.usage].map(([agentId, usage]) => [agentId, {
      agentId, day: usage.day, perAction: new Map(usage.perAction), spentToday: usage.spentToday, spentTotal: usage.lifetime.spent,
    }]))
    for (const { agentId, usage, action, amount } of this.unsent) {
      const row = rows.get(agentId)!
      row.spentTotal = Math.max(0, row.spentTotal - amount)
      if (this.usage.get(agentId) !== usage) continue
      row.spentToday = Math.max(0, row.spentToday - amount)
      const count = row.perAction.get(action)! - 1
      if (count === 0) row.perAction.delete(action)
      else row.perAction.set(action, count)
    }
    return {
      dayOffsetMinutes: this.policy.dayOffsetMinutes ?? 0,
      ...(this.policy.spending === undefined ? {} : { currency: this.policy.spending.currency }),
      agents: [...rows.values()].map(row => ({ ...row, perAction: [...row.perAction] })),
    }
  }

  /** Restore counters into an empty limiter, allowing changes to limits but not accounting units. */
  restore(checkpoint: QuotaCheckpoint, agentId?: string): void {
    if (this.usage.size !== 0) throw new Error('Restore requires an empty quota limiter')
    if (checkpoint.dayOffsetMinutes !== (this.policy.dayOffsetMinutes ?? 0) || checkpoint.currency !== this.policy.spending?.currency
        || !Array.isArray(checkpoint.agents)) throw new TypeError('Incompatible quota checkpoint')
    const restored = new Map<string, DayUsage>()
    for (const row of checkpoint.agents) {
      if (typeof row.agentId !== 'string' || (agentId !== undefined && row.agentId !== agentId) || restored.has(row.agentId)
          || !Number.isSafeInteger(row.day) || !Number.isFinite(row.spentToday) || row.spentToday < 0
          || !Number.isFinite(row.spentTotal) || row.spentTotal < 0 || !Array.isArray(row.perAction)) {
        throw new TypeError('Invalid quota counters or agent identity')
      }
      const perAction = new Map<string, number>()
      let total = 0
      for (const pair of row.perAction) {
        if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || perAction.has(pair[0])
            || !Number.isSafeInteger(pair[1]) || pair[1] <= 0) throw new TypeError('Invalid per-action quota')
        perAction.set(pair[0], pair[1])
        total += pair[1]
      }
      if (!Number.isSafeInteger(total)) throw new TypeError('Invalid quota total')
      restored.set(row.agentId, { day: row.day, total, perAction, spentToday: row.spentToday, lifetime: { spent: row.spentTotal } })
    }
    for (const [id, counters] of restored) this.usage.set(id, counters)
  }

  /** Check without consuming. */
  check(agentId: string, action: string, amount = 0): QuotaDecision {
    return this.checkUsage(this.usageFor(agentId), action, amount)
  }

  private checkUsage(usage: DayUsage, action: string, amount: number): QuotaDecision {
    if (!Number.isFinite(amount) || amount < 0) throw new TypeError('Invalid quota amount')
    const spending = this.policy.spending
    if (spending !== undefined && amount > 0) {
      if (usage.spentToday + amount > spending.dailyLimit) {
        return { allowed: false, scope: 'daily-spending', limit: spending.dailyLimit, used: usage.spentToday }
      }
      if (usage.lifetime.spent + amount > spending.totalLimit) {
        return { allowed: false, scope: 'total-spending', limit: spending.totalLimit, used: usage.lifetime.spent }
      }
    }
    if (this.policy.dailyTotal !== undefined && usage.total >= this.policy.dailyTotal) {
      return { allowed: false, scope: 'total', limit: this.policy.dailyTotal, used: usage.total }
    }
    const limits = this.policy.dailyPerAction
    const actionLimit = limits && Object.hasOwn(limits, action) ? limits[action] : undefined
    const actionUsed = usage.perAction.get(action) ?? 0
    if (actionLimit !== undefined && actionUsed >= actionLimit) {
      return { allowed: false, scope: 'action', limit: actionLimit, used: actionUsed }
    }
    for (const { actions, limit } of this.policy.dailyGroups ?? []) {
      if (!actions.includes(action)) continue
      const used = actions.reduce((sum, name) => sum + (usage.perAction.get(name) ?? 0), 0)
      if (used >= limit) return { allowed: false, scope: 'group', limit, used }
    }
    return { allowed: true }
  }

  /** Check and, when allowed, record one use. */
  consume(agentId: string, action: string, amount = 0): QuotaDecision {
    const reservation = this.reserve(agentId, action, amount)
    if (!reservation.allowed) return reservation
    reservation.includeInCheckpoint()
    return { allowed: true }
  }

  /** Hold capacity until release or write-ahead. Never release a sent command. */
  reserve(agentId: string, action: string, amount = 0): Extract<QuotaDecision, { allowed: false }>
    | { readonly allowed: true; release(): void; includeInCheckpoint(): void } {
    const usage = this.usageFor(agentId)
    const decision = this.checkUsage(usage, action, amount)
    if (!decision.allowed) return decision
    usage.total += 1
    usage.perAction.set(action, (usage.perAction.get(action) ?? 0) + 1)
    usage.spentToday += amount
    usage.lifetime.spent += amount
    const heldUsage = { usage, agentId, action, amount }
    const unsent = this.unsent
    unsent.add(heldUsage)
    let held = true
    return {
      allowed: true,
      includeInCheckpoint() {
        unsent.delete(heldUsage)
      },
      release() {
        if (!held) return
        held = false
        unsent.delete(heldUsage)
        usage.spentToday = Math.max(0, usage.spentToday - amount)
        usage.lifetime.spent = Math.max(0, usage.lifetime.spent - amount)
        // A rollover replaces the bucket. Never debit the new day's usage.
        usage.total -= 1
        const remaining = usage.perAction.get(action)! - 1
        if (remaining === 0) usage.perAction.delete(action)
        else usage.perAction.set(action, remaining)
      },
    }
  }

  private usageFor(agentId: string): DayUsage {
    const day = Math.floor((this.clock.now() + (this.policy.dayOffsetMinutes ?? 0) * 60_000) / DAY_MS)
    const current = this.usage.get(agentId)
    if (current !== undefined && current.day === day) return current
    const fresh: DayUsage = { day, total: 0, perAction: new Map(), spentToday: 0, lifetime: current?.lifetime ?? { spent: 0 } }
    this.usage.set(agentId, fresh)
    return fresh
  }
}
