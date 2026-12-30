/**
 * Responsibilities: Admit model calls against shared or per-NPC windows before they enter the session queue.
 * Contracts: Each admitted attempt counts, including failed, interrupted and abstaining turns. Usage is charged to its admission day.
 * Constraints: Costs are estimates in caller-defined units. This is a local admission policy, not provider billing.
 */
import type { ModelUsage } from '@game-agent/decision'

export interface DecisionLimits {
  readonly dailyCalls?: number
  readonly minIntervalMs?: number
  readonly maxConcurrent?: number
  readonly dailyTokens?: number
  readonly pricing?: { readonly inputPerMillion: number; readonly outputPerMillion: number; readonly dailyCost: number }
  /** Apply this budget only to a node or its subtree. */
  readonly path?: string
}

export type BudgetUsage = { day: number; calls: number; tokens: number; cost: number; lastAt?: number; unreportedCalls?: number }
type Hold = { release(usage?: ModelUsage): void }
type Block = { blocked: 'concurrency' | 'daily' | 'interval' | 'usage-unavailable'; wakeAt?: number }
const DAY = 86_400_000

function isDecisionBudgetPath(value: string): boolean {
  const segments = value.split('/')
  return segments[0] === 'root' && segments.slice(1).every(segment => segment.length > 0 && [...segment].every(char => char >= '0' && char <= '9'))
}

/** Share one instance across the runtimes in a game or realm, or limit a specific decision subtree. */
export class DecisionBudget {
  private active = 0
  private activeToday = 0
  private window: BudgetUsage = { day: 0, calls: 0, tokens: 0, cost: 0 }

  constructor(readonly limits: DecisionLimits) {
    for (const value of [limits.dailyCalls, limits.dailyTokens, limits.minIntervalMs, limits.maxConcurrent]) {
      if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) throw new RangeError('Invalid decision budget')
    }
    const pricing = limits.pricing
    if (pricing && ![pricing.inputPerMillion, pricing.outputPerMillion, pricing.dailyCost].every(n => Number.isFinite(n) && n >= 0)) {
      throw new RangeError('Invalid decision pricing')
    }
    if (limits.path !== undefined && !isDecisionBudgetPath(limits.path)) throw new TypeError('Invalid budget path')
  }

  checkpoint(): BudgetUsage {
    // A restored process can no longer learn the cost of a call that was in flight at capture.
    const unreportedCalls = this.activeToday + (this.window.unreportedCalls ?? 0)
    return { ...this.window, ...(unreportedCalls ? { unreportedCalls } : {}) }
  }

  restore(saved: BudgetUsage): void {
    if (this.active || !Number.isSafeInteger(saved.day) || !Number.isSafeInteger(saved.calls) || saved.calls < 0 ||
        !Number.isSafeInteger(saved.tokens) || saved.tokens < 0 || !Number.isFinite(saved.cost) || saved.cost < 0 ||
        (saved.unreportedCalls !== undefined && (!Number.isSafeInteger(saved.unreportedCalls) ||
          saved.unreportedCalls < 0 || saved.unreportedCalls > saved.calls)) ||
        (saved.lastAt !== undefined && !Number.isFinite(saved.lastAt))) throw new TypeError('Invalid decision usage')
    this.window = { ...saved }
  }

  static acquire(budgets: readonly DecisionBudget[], path: string, at: number): Hold | Block {
    const applicable = [...new Set(budgets)].filter(({ limits }) =>
      limits.path === undefined || path === limits.path || path.startsWith(limits.path + '/'))
    const day = Math.floor(at / DAY)
    for (const budget of applicable) {
      if (budget.window.day < day || (budget.window.day > day && !budget.window.calls && budget.window.lastAt === undefined)) {
        const { lastAt } = budget.window
        budget.window = { day, calls: 0, tokens: 0, cost: 0, ...(lastAt === undefined ? {} : { lastAt }) }
        budget.activeToday = 0
      }
      const { window, limits, active } = budget
      const metered = limits.pricing !== undefined || limits.dailyTokens !== undefined
      if (active >= (limits.maxConcurrent ?? (metered ? 1 : Infinity))) return { blocked: 'concurrency' }
      if (metered && window.unreportedCalls) return { blocked: 'usage-unavailable', wakeAt: (window.day + 1) * DAY }
      if (window.calls >= (limits.dailyCalls ?? Infinity) || window.tokens >= (limits.dailyTokens ?? Infinity) ||
          window.cost >= (limits.pricing?.dailyCost ?? Infinity)) return { blocked: 'daily', wakeAt: (window.day + 1) * DAY }
      const next = (window.lastAt ?? -Infinity) + (limits.minIntervalMs ?? 0)
      if (at < next) return { blocked: 'interval', wakeAt: next }
    }
    const reservations = applicable.map(budget => {
      const window = budget.window
      budget.active++
      budget.activeToday++
      window.calls++
      window.lastAt = at
      return { budget, window }
    })
    return {
      release(usage) {
        for (const { budget, window } of reservations.splice(0)) {
          budget.active--
          if (budget.window === window) budget.activeToday--
          const price = budget.limits.pricing
          const cost = price && usage ? (usage.inputTokens * price.inputPerMillion + usage.outputTokens * price.outputPerMillion) / 1_000_000 : 0
          if (!usage || ![usage.inputTokens, usage.outputTokens, usage.cachedInputTokens].every(n => Number.isSafeInteger(n) && n >= 0)
              || usage.cachedInputTokens > usage.inputTokens || !Number.isSafeInteger(window.tokens + usage.inputTokens + usage.outputTokens)
              || !Number.isFinite(window.cost + cost)) {
            window.unreportedCalls = (window.unreportedCalls ?? 0) + 1
            continue
          }
          window.tokens += usage.inputTokens + usage.outputTokens
          window.cost += cost
        }
      },
    }
  }
}
