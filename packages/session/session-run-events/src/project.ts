/**
 * Responsibilities: Project durable Session events into run events, the vocabulary of the headless `--json` stream.
 * Contracts: `createRunEventProjector()` returns a stateful projector for one Session's events in log order:
 *   `turn/start`, `step/start`, `step/end`, and `turn/end` become `status` events; each committed `assistant/message`
 *   block becomes `thinking` (reasoning) or `text`; `tool/call` becomes `tool_call` with its arguments parsed as the
 *   executor parses them; an appended `tool/result` becomes `tool_result`. A compaction replacement of an older
 *   result and approval audit events become `approval` events; a discarded attempt, a compaction replacement, and
 *   every other event type project nothing. `step_end` carries the usage summed over
 *   the step's attempts, and omits it when any attempt reported no sample. Text and reasoning come only from committed
 *   messages, never from a live attempt that may still be retried. A usage sample counts only when its input and
 *   output counts are non-negative safe integers; an optional bucket that is not one counts as unreported.
 * Constraints: Pure and structural: an event is read as `{ type, data, surfaceOp }`, so the in-memory event a Host
 *   listener receives and the wire event a remote client follows project the same way. Fields are copied as the
 *   event carries them; a field of the wrong shape is skipped instead of throwing, because wire data is not trusted.
 *   The opening `session` event and the terminal answer belong to each writer, not to this projection.
 */

/** One Session event as either face sees it: an in-memory event or a wire event. */
export interface RunEventSource {
  /** Session event type, such as `turn/start`. */
  readonly type: string
  /** Event payload. */
  readonly data: unknown
  /** Surface placement; `'append'` for an event that adds to the conversation surface. */
  readonly surfaceOp?: unknown
}

/** Provider token accounting for one step. */
export interface RunStepUsage {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly totalTokens?: number
  readonly cacheReadTokens?: number
  readonly cacheWriteTokens?: number
  readonly reasoningTokens?: number
}

/** One projected run event. Fields copied from the Session event keep the type the event carries. */
export type RunEvent =
  | { readonly type: 'status'; readonly phase: 'turn_start'; readonly turn: unknown }
  | { readonly type: 'status'; readonly phase: 'step_start'; readonly turn: unknown; readonly step: unknown }
  | {
    readonly type: 'status'
    readonly phase: 'step_end'
    readonly turn: unknown
    readonly step: unknown
    readonly usage?: RunStepUsage
  }
  | { readonly type: 'status'; readonly phase: 'turn_end'; readonly turn: unknown; readonly reason: unknown }
  | { readonly type: 'thinking'; readonly text: string }
  | { readonly type: 'text'; readonly text: string }
  | {
    readonly type: 'approval'
    readonly id: string
    readonly state: 'asked'
    readonly tool: string
    readonly callId?: string
    readonly reason?: string
  }
  | {
    readonly type: 'approval'
    readonly id: string
    readonly state: 'decided'
    readonly outcome: 'allowed-once' | 'rejected' | 'cancelled' | 'unavailable'
  }
  | { readonly type: 'tool_call'; readonly callId: unknown; readonly tool: unknown; readonly input: unknown }
  | {
    readonly type: 'tool_result'
    readonly callId: unknown
    readonly status: 'completed' | 'error'
    readonly result: string
    readonly error?: unknown
  }

/** Stateful projection of one Session's events. */
export interface RunEventProjector {
  /**
   * Project one Session event.
   * @param event - the next event of the Session, in log order.
   * @returns the run events it yields: none, one, or one per content block of an assistant message.
   */
  project(event: RunEventSource): RunEvent[]
  /** Mark the current step's accumulated usage incomplete after the caller observes an event gap. */
  markGap?(): void
}

/** Accumulated usage for one step plus whether every attempt reported a sample. */
interface StepUsageState {
  usage: RunStepUsage | undefined
  /** False once any attempt in the step omitted a usage sample. */
  complete: boolean
}

type Fields = Readonly<Record<string, unknown>>

function fields(value: unknown): Fields | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Fields : undefined
}

function list(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}

/** Optional usage buckets, summed only when every contribution reports them. */
const OPTIONAL_USAGE_KEYS = ['totalTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens'] as const

function tokenCount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

/**
 * A normalized usage sample, or undefined when the required counts are missing or invalid. An optional bucket that is
 * not a non-negative safe integer counts as unreported, so malformed wire data cannot corrupt a step total.
 */
function usageOf(value: unknown): RunStepUsage | undefined {
  const usage = fields(value)
  const inputTokens = tokenCount(usage?.['inputTokens'])
  const outputTokens = tokenCount(usage?.['outputTokens'])
  if (inputTokens === undefined || outputTokens === undefined) return undefined
  const optional: Partial<Record<typeof OPTIONAL_USAGE_KEYS[number], number>> = {}
  for (const key of OPTIONAL_USAGE_KEYS) {
    const count = tokenCount(usage?.[key])
    if (count !== undefined) optional[key] = count
  }
  return { inputTokens, outputTokens, ...optional }
}

/** The usage a provider reported in one attempt's stream: its last `usage` chunk. */
function streamUsage(stream: unknown): RunStepUsage | undefined {
  const records = list(stream)
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = fields(records[index])
    const chunk = fields(record?.['chunk'])
    if (record?.['type'] === 'chunk' && chunk?.['type'] === 'usage') return usageOf(chunk['usage'])
  }
  return undefined
}

/**
 * Accumulate one step's usage across its attempts. A retried attempt keeps its usage only in its `assistant/attempt`
 * stream, so the committed message alone would under-report billed tokens. An attempt that reports no sample makes the
 * step total unknowable, so the step omits usage rather than publish a partial sum; an optional bucket is summed only
 * when every contribution reports it.
 */
function addUsage(state: StepUsageState, next: RunStepUsage | undefined): StepUsageState {
  if (next === undefined) return { usage: state.usage, complete: false }
  if (state.usage === undefined) return { usage: next, complete: state.complete }
  const total = state.usage
  const sum = (a: number | undefined, b: number | undefined): number | undefined =>
    a === undefined || b === undefined ? undefined : a + b
  const totalTokens = sum(total.totalTokens, next.totalTokens)
  const cacheReadTokens = sum(total.cacheReadTokens, next.cacheReadTokens)
  const cacheWriteTokens = sum(total.cacheWriteTokens, next.cacheWriteTokens)
  const reasoningTokens = sum(total.reasoningTokens, next.reasoningTokens)
  return {
    usage: {
      inputTokens: total.inputTokens + next.inputTokens,
      outputTokens: total.outputTokens + next.outputTokens,
      ...totalTokens === undefined ? {} : { totalTokens },
      ...cacheReadTokens === undefined ? {} : { cacheReadTokens },
      ...cacheWriteTokens === undefined ? {} : { cacheWriteTokens },
      ...reasoningTokens === undefined ? {} : { reasoningTokens },
    },
    complete: state.complete,
  }
}

/**
 * Parse raw tool-call arguments as the executor does: empty input is `{}`, and invalid or non-round-trippable JSON
 * (a non-finite number) stays text. A value that is not a string is kept as it is.
 */
function parseArguments(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw
  if (raw === '') return {}
  const seen = { nonFinite: false }
  try {
    const parsed: unknown = JSON.parse(raw, (_key, value: unknown) => {
      // `1e400` is valid JSON but parses to Infinity, which JSON.stringify reports as null; keep the raw text rather
      // than misdescribe the call.
      if (typeof value === 'number' && !Number.isFinite(value)) seen.nonFinite = true
      return value
    })
    return seen.nonFinite ? raw : parsed
  } catch {
    return raw
  }
}

/** Join the text blocks of a tool result's model-facing content. */
function resultText(blocks: unknown): string {
  return list(blocks)
    .map(fields)
    .filter((block): block is Fields => block?.['type'] === 'text' && typeof block['text'] === 'string')
    .map(block => block['text'] as string)
    .join('')
}

/**
 * Create the run-event projection of one Session.
 * @returns a projector to feed that Session's events in log order.
 */
export function createRunEventProjector(): RunEventProjector {
  let stepUsage: StepUsageState = { usage: undefined, complete: true }
  return {
    markGap() {
      stepUsage = { ...stepUsage, complete: false }
    },
    project(event: RunEventSource): RunEvent[] {
      const data = fields(event.data) ?? {}
      switch (event.type) {
        case 'turn/start':
          return [{ type: 'status', phase: 'turn_start', turn: data['turn'] }]
        case 'step/start':
          stepUsage = { usage: undefined, complete: true }
          return [{ type: 'status', phase: 'step_start', turn: data['turn'], step: data['step'] }]
        case 'assistant/attempt':
          // A retried attempt has no committed message; its billed tokens live only in the stream.
          stepUsage = addUsage(stepUsage, streamUsage(data['stream']))
          return []
        case 'assistant/message': {
          stepUsage = addUsage(stepUsage, usageOf(data['usage']) ?? streamUsage(data['stream']))
          const projected: RunEvent[] = []
          for (const block of list(fields(data['message'])?.['content']).map(fields)) {
            if (typeof block?.['text'] !== 'string') continue
            if (block['type'] === 'reasoning') projected.push({ type: 'thinking', text: block['text'] })
            else if (block['type'] === 'text') projected.push({ type: 'text', text: block['text'] })
          }
          return projected
        }
        case 'step/end': {
          const { usage, complete } = stepUsage
          stepUsage = { usage: undefined, complete: true }
          return [{
            type: 'status', phase: 'step_end', turn: data['turn'], step: data['step'],
            // A partial sum would read as an exact total, so omit it when any attempt failed to report usage.
            ...complete && usage !== undefined ? { usage } : {},
          }]
        }
        case 'turn/end':
          return [{ type: 'status', phase: 'turn_end', turn: data['turn'], reason: data['reason'] }]
        case 'approval/asked': {
          const id = data['id']
          const tool = data['toolName']
          if (typeof id !== 'string' || id.length === 0 || typeof tool !== 'string' || tool.length === 0) return []
          return [{
            type: 'approval', id, state: 'asked', tool,
            ...typeof data['callId'] === 'string' ? { callId: data['callId'] } : {},
            ...typeof data['reason'] === 'string' ? { reason: data['reason'] } : {},
          }]
        }
        case 'approval/decided': {
          const id = data['id']
          const outcome = data['outcome']
          if (typeof id !== 'string' || id.length === 0
            || !['allowed-once', 'rejected', 'cancelled', 'unavailable'].includes(String(outcome))) return []
          return [{ type: 'approval', id, state: 'decided', outcome: outcome as 'allowed-once' | 'rejected' | 'cancelled' | 'unavailable' }]
        }
        case 'tool/call':
          return [{ type: 'tool_call', callId: data['callId'], tool: data['name'], input: parseArguments(data['arguments']) }]
        case 'tool/result': {
          // Compaction replaces older results in the surface; those are history, not new output, and would otherwise
          // duplicate a callId.
          if (event.surfaceOp !== 'append') return []
          const message = fields(data['message']) ?? {}
          return [{
            type: 'tool_result',
            callId: message['toolCallId'],
            status: message['isError'] === true ? 'error' : 'completed',
            result: resultText(message['content']),
            ...data['error'] === undefined ? {} : { error: data['error'] },
          }]
        }
        default:
          return []
      }
    },
  }
}
