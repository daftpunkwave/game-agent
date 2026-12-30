/**
 * Responsibilities: Single entry for everything the game reports: settle intents, crop to player-visible data, tag player text, store in the inbox.
 * Contracts: Stage order is fixed (settle, crop, tag, store); settlement sees raw correlation ids, cognition sees only cropped data.
 * Constraints: Behavior trees and models must never receive raw events or snapshots; they read the inbox and `observe()` output only.
 */
import { isJsonObject, type ActionFeedback, type AgentEvent, type JsonObject, type Observation, type RawGameEvent, type RawSnapshot } from '@game-agent/contracts'
import type { EventInbox, InboxEntry } from '@game-agent/inbox'
import type { IntentLedger, LedgerEntry, SettlementMatch } from '@game-agent/intent-ledger'
import type { TraceSink } from '@game-agent/trace'
import { DEFAULT_SCREEN_RULES, tagPlayerText, type TextScreenRule } from './untrusted-text.ts'
import { cropFields, retainVisibleFields, validateVisibilityPolicy, type ViewRule, type VisibilityPolicy } from './visibility.ts'

/** Collaborators of the ingress gateway. */
export interface IngressDependencies {
  readonly ledger: IntentLedger
  readonly inbox: EventInbox
  readonly policy: VisibilityPolicy
  readonly trace: TraceSink
  readonly screenRules?: readonly TextScreenRule[]
  readonly maxPlayerTextLength?: number
}

/** Result of accepting one raw event. */
export type IngressOutcome = { readonly feedback?: ActionFeedback } & (
  | { readonly kind: 'stored'; readonly entry: InboxEntry; readonly settlement: SettlementMatch }
  | { readonly kind: 'duplicate'; readonly settlement: SettlementMatch }
)

const DEFAULT_MAX_PLAYER_TEXT = 500

/** Inbound gateway for one agent or shard. */
export class IngressGateway {
  private readonly deps: IngressDependencies

  constructor(deps: IngressDependencies) {
    validateVisibilityPolicy(deps.policy)
    this.deps = deps
  }

  /** Process one raw event through every stage. */
  accept(raw: RawGameEvent): IngressOutcome {
    const settlement = this.deps.ledger.settleFromEvent(raw)
    const { events } = this.deps.policy
    const rule = Object.hasOwn(events, raw.type) ? events[raw.type] : undefined
    const { fields, audit } = cropFields(raw.fields, rule, this.deps.policy.budget)
    const untrusted = (raw.playerText ?? []).map((text) => ({
      ...tagPlayerText(text, this.deps.screenRules ?? DEFAULT_SCREEN_RULES, this.deps.maxPlayerTextLength ?? DEFAULT_MAX_PLAYER_TEXT),
      ...(rule?.exposeSpeakerRef === true && typeof text.speakerRef === 'string' && text.speakerRef.trim() && text.speakerRef.length <= 128
        ? { speakerRef: text.speakerRef } : {}),
    }))
    const event: AgentEvent = {
      eventId: raw.eventId,
      agentId: raw.agentId,
      type: raw.type,
      occurredAt: raw.occurredAt,
      fields,
      untrusted,
      ...(settlement.kind === 'settled' ? { settledIntentId: settlement.entry.intent.intentId } : {}),
    }
    const entry = this.deps.inbox.append(event)
    this.deps.trace.write({
      at: raw.occurredAt,
      agentId: raw.agentId,
      category: settlement.kind === 'settled' ? 'settlement' : 'ingress',
      name: raw.type,
      tags: rule?.tags ?? [],
      detail: {
        settlement: settlement.kind,
        ...(settlement.kind === 'settled' ? { intentId: settlement.entry.intent.intentId, state: settlement.entry.state } : {}),
        removedFields: audit.removed,
        coarsenedFields: audit.coarsened,
        flaggedTexts: untrusted.filter((text) => text.flags.length > 0).length,
        stored: entry !== undefined,
      },
    })
    const result = entry === undefined ? { kind: 'duplicate', settlement } as const : { kind: 'stored', entry, settlement } as const
    if (settlement.kind !== 'settled') return result
    const { intentId, source, action } = settlement.entry.intent
    return {
      ...result,
      feedback: {
        intentId, source, action, via: 'event', at: event.occurredAt,
        state: settlement.entry.state === 'succeeded' ? 'succeeded' : 'failed',
        fields: structuredClone(event.fields),
      },
    }
  }

  /** Project receipt and status-query evidence. Event fields have their own ingress policy. */
  commandFeedback(entry: LedgerEntry, via: 'receipt' | 'transport' | 'deadline' | 'query'): ActionFeedback {
    const { intent: { action, source, intentId }, state } = entry
    if (state === 'recorded' || state === 'sent') throw new Error('Command has no receipt yet')
    const feedback = { action, source, intentId, state, via, at: entry.history.at(-1)!.at } as const
    const { actionResults, budget } = this.deps.policy
    const rule = actionResults && Object.hasOwn(actionResults, action) ? actionResults[action] : undefined
    if (rule === undefined || via === 'transport' || via === 'deadline') return feedback
    const raw = state === 'succeeded' && entry.outcome !== undefined
      ? isJsonObject(entry.outcome) ? entry.outcome : { value: entry.outcome }
      : (state === 'failed' || state === 'rejected') && entry.reason !== undefined ? { reason: entry.reason } : undefined
    if (raw === undefined) return feedback
    return { ...feedback, fields: cropFields(raw, rule, budget).fields }
  }

  /** Crop a raw snapshot into the observation cognition may read. */
  observe(snapshot: RawSnapshot): Observation {
    return this.projectViews(snapshot, (raw, rule) => cropFields(raw, rule, this.deps.policy.budget).fields)
  }

  /** A supplied patch root replaces the whole previous value even when none of its children survive cropping. */
  visibleRoots(view: string, patch: JsonObject): readonly string[] {
    const { views } = this.deps.policy
    const rule = Object.hasOwn(views, view) ? views[view] : undefined
    const roots = new Set<string>()
    for (const { path } of rule?.fields ?? []) {
      const root = path.split('.', 1)[0]!
      if (Object.hasOwn(patch, root)) roots.add(root)
    }
    return [...roots]
  }

  /** Restore the per-view field budget after merging cropped patches, without transforming values twice. */
  retainVisible(observation: Observation): Observation {
    const { maxFieldsPerView } = this.deps.policy.budget
    return this.projectViews(observation, (source, rule) => retainVisibleFields(source, rule, maxFieldsPerView))
  }

  private projectViews(source: Observation, select: (fields: JsonObject, rule: ViewRule) => JsonObject): Observation {
    const { views } = this.deps.policy
    const selected: [string, JsonObject][] = []
    for (const [name, fields] of Object.entries(source.views)) {
      const rule = Object.hasOwn(views, name) ? views[name] : undefined
      if (rule !== undefined) selected.push([name, select(fields, rule)])
    }
    return { agentId: source.agentId, takenAt: source.takenAt, views: Object.fromEntries(selected) }
  }
}
