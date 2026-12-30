/**
 * Responsibilities: Maintain a bounded, time-aware projection of cropped game observations.
 * Contracts: A full read replaces all facts, a patch replaces top-level fields, and explicit removals win.
 * Constraints: History never authorizes a command. An event may invalidate facts but cannot create a visible value.
 */
import { isJsonObject, type AgentEvent, type JsonObject, type JsonValue, type Observation, type RawSnapshot } from '@game-agent/contracts'
import type { Clock } from '@game-agent/ports'

export interface WorldFieldPolicy {
  readonly view: string
  readonly field: string
  /** Maximum age in the same clock domain as snapshot.takenAt. */
  readonly ttlMs?: number
  /** Opt in to keeping the previous evidence after it becomes unknown. */
  readonly rememberMs?: number
  readonly invalidateOn?: readonly string[]
}

export interface WorldPolicy {
  readonly fields?: readonly WorldFieldPolicy[]
  readonly historyLimit?: number
}

/** Monotonic observation watermarks that must survive a process restart. */
export type WorldWatermarks = {
  readonly latest?: number
  readonly invalidatedAt: readonly { readonly view: string; readonly field: string; readonly at: number }[]
}

type Fact = { view: string; field: string; value: JsonValue; observedAt: number; source: 'snapshot' | 'patch' }
type LostFact = Fact & {
  lostAt: number
  reason: 'missing' | 'removed' | 'expired' | 'event' | 'gap' | 'restart'
  eventId?: string
  forgetAt: number
}

const keyOf = (view: string, field: string) => JSON.stringify([view, field])
const reasons = new Set<LostFact['reason']>(['missing', 'removed', 'expired', 'event', 'gap', 'restart'])

function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(isJsonValue)
  if (!isJsonObject(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return (prototype === Object.prototype || prototype === null) && Object.values(value).every(isJsonValue)
}

/** Only the runtime writes observations. Returned values are detached from the admission state. */
export class WorldState {
  private readonly policies = new Map<string, WorldFieldPolicy>()
  private readonly current = new Map<string, Fact>()
  private readonly retired = new Map<string, LostFact>()
  private readonly invalidatedAt = new Map<string, number>()
  private readonly capacity: number
  private latest = -Infinity
  private cached: Observation | undefined

  constructor(private readonly agentId: string, private readonly clock: Clock, private readonly mirror: Map<string, JsonValue>, policy: WorldPolicy = {}) {
    this.capacity = policy.historyLimit ?? 32
    if (!Number.isSafeInteger(this.capacity) || this.capacity < 0) throw new RangeError('Invalid history limit')
    for (const rule of policy.fields ?? []) {
      const key = keyOf(rule.view, rule.field)
      if (!rule.view || !rule.field || this.policies.has(key)) throw new TypeError('Invalid or duplicate field policy')
      for (const ms of [rule.ttlMs, rule.rememberMs]) {
        if (ms !== undefined && (!Number.isSafeInteger(ms) || ms <= 0)) throw new RangeError('Invalid fact lifetime')
      }
      this.policies.set(key, structuredClone(rule))
    }
  }

  /** Accept only fields already cropped by the ingress gateway. */
  apply(observation: Observation, update: Pick<RawSnapshot, 'mode' | 'removed'> = {},
    project?: (merged: Observation) => Observation): boolean {
    const { takenAt, views } = observation
    if (observation.agentId !== this.agentId || !Number.isFinite(takenAt)) throw new Error('Invalid snapshot identity or timestamp')
    if (takenAt < this.latest) return false
    const patch = update.mode === 'patch'
    if (!patch && update.mode !== undefined && update.mode !== 'full') throw new TypeError('Unknown observation mode')
    this.expire()
    const changed = new Map<string, Fact>()
    for (const [view, fields] of Object.entries(views)) {
      for (const [field, value] of Object.entries(fields)) {
        const key = keyOf(view, field)
        if ((this.invalidatedAt.get(key) ?? -Infinity) >= takenAt) continue
        changed.set(key, { view, field, value: structuredClone(value), observedAt: takenAt, source: patch ? 'patch' : 'snapshot' })
      }
    }
    this.latest = takenAt
    for (const { view, field } of update.removed ?? []) {
      const key = keyOf(view, field)
      changed.delete(key)
      this.retire(key, 'removed')
    }
    if (!patch) {
      for (const key of this.current.keys()) if (!changed.has(key)) this.retire(key, 'missing')
    }
    for (const [key, fact] of changed) {
      this.current.set(key, fact)
      this.retired.delete(key)
      this.invalidatedAt.delete(key)
      this.mirror.set(`${fact.view}.${fact.field}`, structuredClone(fact.value))
    }
    this.cached = undefined
    this.expire()
    if (patch && project) this.restrict(project(this.observation()))
    return true
  }

  /** Reapply the view budget without refreshing timestamps or memorizing excluded values. */
  private restrict(projection: Observation): void {
    for (const [key, fact] of this.current) {
      const { view, field } = fact
      const fields = Object.hasOwn(projection.views, view) ? projection.views[view] : undefined
      if (!fields || !Object.hasOwn(fields, field)) {
        this.current.delete(key)
        this.mirror.delete(`${view}.${field}`)
      } else if (typeof fact.value === 'object' && fact.value !== null) {
        fact.value = fields[field]!
        this.mirror.set(`${view}.${field}`, structuredClone(fact.value))
      }
    }
    this.cached = undefined
  }

  invalidate(event: AgentEvent): void {
    if (event.agentId !== this.agentId || !Number.isFinite(event.occurredAt)) return
    for (const [key, rule] of this.policies) {
      if (!rule.invalidateOn?.includes(event.type)) continue
      if ((this.current.get(key)?.observedAt ?? -Infinity) > event.occurredAt) continue
      this.invalidatedAt.set(key, Math.max(this.invalidatedAt.get(key) ?? -Infinity, event.occurredAt))
      this.retire(key, 'event', event.eventId)
    }
  }

  reset(reason: 'restart' | 'gap'): void {
    for (const key of this.current.keys()) this.retire(key, reason)
    this.cached = undefined
  }

  /** Remove facts even between ticks, including during a command's dispatch delay. */
  expire(): number | undefined {
    const now = this.clock.now()
    let next: number | undefined
    for (const [key, fact] of this.current) {
      const ttl = this.policies.get(key)?.ttlMs
      if (ttl === undefined) continue
      const at = fact.observedAt + ttl
      if (at <= now) this.retire(key, 'expired', undefined, at)
      else next = Math.min(next ?? at, at)
    }
    for (const [key, fact] of this.retired) if (fact.forgetAt <= now) this.retired.delete(key)
    return next
  }

  private retire(key: string, reason: LostFact['reason'], eventId?: string, lostAt = this.clock.now()): void {
    const fact = this.current.get(key)
    if (!fact) return
    this.current.delete(key)
    this.cached = undefined
    this.mirror.delete(`${fact.view}.${fact.field}`)
    const remember = this.policies.get(key)?.rememberMs
    if (!remember || this.capacity === 0) return
    if (lostAt + remember <= this.clock.now()) return
    this.retired.set(key, { ...fact, lostAt, reason, forgetAt: lostAt + remember, ...(eventId === undefined ? {} : { eventId }) })
    if (this.retired.size > this.capacity) this.retired.delete(this.retired.keys().next().value!)
  }

  observation(): Observation {
    this.expire()
    if (!this.cached) {
      const views: Record<string, JsonObject> = Object.create(null)
      for (const { view, field, value } of this.current.values()) (views[view] ??= Object.create(null))[field] = value
      this.cached = { agentId: this.agentId, takenAt: Number.isFinite(this.latest) ? this.latest : this.clock.now(), views }
    }
    return structuredClone(this.cached)
  }

  inspect(view: string, field: string): { state: 'known'; fact: Fact } | { state: 'unknown'; previous?: LostFact } {
    this.expire()
    const key = keyOf(view, field)
    const fact = this.current.get(key)
    if (fact) return { state: 'known', fact: structuredClone(fact) }
    const previous = this.retired.get(key)
    return previous ? { state: 'unknown', previous: structuredClone(previous) } : { state: 'unknown' }
  }

  history(): LostFact[] {
    this.expire()
    return structuredClone([...this.retired.values()])
  }

  /** Persist only explicitly remembered facts. Never restore them as visible state. */
  checkpoint(): LostFact[] {
    const facts = this.history()
    if (this.capacity === 0) return []
    const lostAt = this.clock.now()
    for (const [key, fact] of this.current) {
      const remember = this.policies.get(key)?.rememberMs
      if (remember) facts.push({ ...structuredClone(fact), reason: 'restart', lostAt, forgetAt: lostAt + remember })
    }
    return facts.slice(-this.capacity)
  }

  checkpointWatermarks(): WorldWatermarks {
    return {
      ...(Number.isFinite(this.latest) ? { latest: this.latest } : {}),
      invalidatedAt: [...this.invalidatedAt].map(([key, at]) => {
        const [view, field] = JSON.parse(key) as [string, string]
        return { view, field, at }
      }),
    }
  }

  /** A restart never upgrades historical evidence into currently visible facts. */
  restore(history: readonly LostFact[], watermarks?: WorldWatermarks): void {
    if (!Array.isArray(history)) throw new TypeError('Invalid world history')
    if (watermarks !== undefined && (!isJsonObject(watermarks) ||
        (watermarks.latest !== undefined && !Number.isFinite(watermarks.latest)) ||
        !Array.isArray(watermarks.invalidatedAt))) throw new TypeError('Invalid world watermarks')
    this.retired.clear()
    this.latest = watermarks?.latest ?? -Infinity
    this.invalidatedAt.clear()
    for (const item of watermarks?.invalidatedAt ?? []) {
      if (!isJsonObject(item) || typeof item.view !== 'string' || !item.view || typeof item.field !== 'string' || !item.field || !Number.isFinite(item.at)) {
        throw new TypeError('Invalid world watermarks')
      }
      this.invalidatedAt.set(keyOf(item.view, item.field), item.at)
    }
    for (const fact of history.slice(-this.capacity)) {
      if (!isJsonObject(fact) || typeof fact.view !== 'string' || !fact.view || typeof fact.field !== 'string' || !fact.field ||
          !isJsonValue(fact.value) || !Number.isFinite(fact.observedAt) || !Number.isFinite(fact.lostAt) ||
          !Number.isFinite(fact.forgetAt) || (fact.source !== 'snapshot' && fact.source !== 'patch') || !reasons.has(fact.reason as LostFact['reason']) ||
          (fact.eventId !== undefined && typeof fact.eventId !== 'string')) throw new TypeError('Invalid world history')
      const checked = fact as unknown as LostFact
      const key = keyOf(checked.view, checked.field)
      const lifetime = this.policies.get(key)?.rememberMs
      if (this.capacity && lifetime) {
        this.retired.set(key, structuredClone({ ...checked, forgetAt: Math.min(checked.forgetAt, checked.lostAt + lifetime) }))
      }
    }
    this.expire()
  }
}
