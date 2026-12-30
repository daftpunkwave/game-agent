/**
 * Responsibilities: Keep attributed social evidence across turns, display-name changes and restarts.
 * Contracts: Only a visible speaker reference links messages. Game code supplies trust updates and attributed reports.
 * Constraints: No identity inference from names or prose. Reports cannot populate the observation or grant actions.
 */
import type { AgentEvent, JsonObject } from '@game-agent/contracts'
import type { Clock } from '@game-agent/ports'

type Relationship = {
  actorRef: string
  name: string
  lastSeenAt: number
  sourceEventId: string
  trust?: { value: number; at: number; source: string }
}

export type Report = {
  kind: 'report' | 'inference'
  source: string
  subject: string
  text: string
  at: number
  expiresAt: number
}

export type SocialCheckpoint = { actors: Relationship[]; reports: Report[] }

function label(value: string, limit = 128): boolean {
  return typeof value === 'string' && !!value.trim() && value.length <= limit
}

/** A bounded, per-account memory. Eviction never discards an outstanding obligation held by the goal board. */
export class SocialMemory {
  private readonly actors = new Map<string, Relationship>()
  private readonly reports = new Map<string, Report>()

  constructor(private readonly clock: Clock, private readonly capacity = 128) {
    if (!Number.isSafeInteger(capacity) || capacity < 0) throw new RangeError('Invalid social memory capacity')
  }

  observe(event: AgentEvent): void {
    if (!this.capacity || !Number.isFinite(event.occurredAt)) return
    for (const { speakerRef, speaker } of event.untrusted) {
      if (!speakerRef || !label(speakerRef) || !label(speaker, 256)) continue
      const known = this.actors.get(speakerRef)
      if (known && known.lastSeenAt > event.occurredAt) continue
      this.actors.delete(speakerRef)
      this.actors.set(speakerRef, {
        ...known, actorRef: speakerRef, name: speaker, lastSeenAt: event.occurredAt, sourceEventId: event.eventId,
      })
      if (this.actors.size > this.capacity) this.actors.delete(this.actors.keys().next().value!)
    }
  }

  relationship(actorRef: string): Relationship | undefined {
    return structuredClone(this.actors.get(actorRef))
  }

  /** Trust is supplied by an authorized game rule, never by text or a model tool. */
  setTrust(actorRef: string, value: number, source: string): void {
    const actor = this.actors.get(actorRef)
    if (!actor || !Number.isFinite(value) || Math.abs(value) > 1 || !label(source)) throw new Error('Invalid trust update')
    actor.trust = { value, source, at: this.clock.now() }
  }

  remember(report: Report): void {
    this.pruneReports()
    if (!['report', 'inference'].includes(report.kind) || !label(report.subject) || !label(report.source) ||
        !label(report.text, 512) || !Number.isFinite(report.at) || !Number.isFinite(report.expiresAt) ||
        report.at > this.clock.now() || report.expiresAt <= report.at) throw new Error('Invalid report')
    if (report.expiresAt <= this.clock.now() || !this.capacity) return
    const id = JSON.stringify([report.kind, report.subject, report.source])
    if ((this.reports.get(id)?.at ?? -Infinity) > report.at) return
    this.reports.delete(id)
    this.reports.set(id, structuredClone(report))
    if (this.reports.size > this.capacity) this.reports.delete(this.reports.keys().next().value!)
  }

  checkpoint(): SocialCheckpoint {
    this.pruneReports()
    return structuredClone({ actors: [...this.actors.values()], reports: [...this.reports.values()] })
  }

  private pruneReports(): void {
    const now = this.clock.now()
    for (const [key, report] of this.reports) if (report.expiresAt <= now) this.reports.delete(key)
  }

  context(): JsonObject {
    const { actors, reports } = this.checkpoint()
    return { ...(actors.length ? { actors: actors.slice(-16) } : {}), ...(reports.length ? { reports: reports.slice(-16) } : {}) }
  }

  restore(saved: SocialCheckpoint): void {
    const next = new SocialMemory(this.clock, this.capacity)
    for (const actor of saved.actors) {
      if (!label(actor.actorRef) || !label(actor.name, 256) || !Number.isFinite(actor.lastSeenAt) ||
          typeof actor.sourceEventId !== 'string' || next.actors.has(actor.actorRef) ||
          (actor.trust && (!Number.isFinite(actor.trust.value) || Math.abs(actor.trust.value) > 1 ||
            !Number.isFinite(actor.trust.at) || !label(actor.trust.source)))) throw new Error('Invalid social checkpoint')
      next.actors.set(actor.actorRef, structuredClone(actor))
    }
    for (const report of saved.reports) next.remember(report)
    this.actors.clear()
    this.reports.clear()
    if (!this.capacity) return
    for (const [key, actor] of [...next.actors].slice(-this.capacity)) this.actors.set(key, actor)
    for (const [key, report] of next.reports) this.reports.set(key, report)
  }
}
