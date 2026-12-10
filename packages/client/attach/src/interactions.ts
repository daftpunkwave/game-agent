/**
 * Responsibilities: Receive the approvals and questions a host forwards for the followed Session and let the user
 *   answer them from the terminal.
 * Contracts: `installInteractions` registers the client `agent` Context adapter for exactly one Session: forwarded
 *   requests for that Session reach this queue, and requests for any other Session resolve to no Context, so the
 *   gateway client answers `next` and other clients or the host's own policy decide them. Each request gets a short
 *   `ref` (`a1`, `q1`, ...) and is reported `pending`. `answerApproval(ref, allow)` settles an approval with
 *   `'allowed-once'` or `'rejected'`; `answerQuestion(ref, choices)` settles a question batch. When the host withdraws
 *   a request (another client answered first, or the host's deadline settled it), the item is reported `withdrawn`;
 *   when the connection drops, it is reported `interrupted`, because the host keeps the request and delivers it again
 *   after reconnection, where it is reported `pending` again under the same `ref`. With `answer: false` nothing is
 *   registered and every request is left to others.
 * Constraints: This client never decides on its own; a request stays pending until the user answers or the host
 *   withdraws it. Redeliveries use the stable request id when the Host supplies one, with a field-based fallback for
 *   older Hosts.
 */
import type { Context } from '@game-agent/kernel'
// Declares the `agent` key of the Typert Context map that `registerClient('agent', ...)` names. Imported here rather
// than reached through another package: an augmentation-only import does not survive in emitted declarations.
import type {} from '@game-agent/agent/types'
import type { SessionId } from '@game-agent/session/types'
import type { ApprovalOutcome } from '@game-agent/user-approval/types'
import type { AskUserQuestionAnswer, AskUserQuestionItem } from '@game-agent/user-questions/types'
import type {} from '@game-agent/api-remotes/types'
import type { ApprovalView, QuestionView } from './render.ts'

/** Receives the terminal view of every state change. */
export type InteractionReporter = (view: ApprovalView | QuestionView) => void

/** Pending interactions of one followed Session. */
export interface InteractionQueue {
  /** Refs of pending items in arrival order. */
  pending(): readonly string[]
  /** The view of one pending item. */
  view(ref: string): ApprovalView | QuestionView | undefined
  /**
   * Answer a pending approval.
   * @returns false when no pending approval has this ref.
   */
  answerApproval(ref: string, allow: boolean): boolean
  /**
   * Settle one pending approval from its durable audit decision.
   * @returns false when no forwarded request carries this request ID.
   */
  settleApproval(requestId: string, outcome: ApprovalOutcome): boolean
  /**
   * Answer a pending question batch: one entry per question, each the 1-based option numbers (comma-separated) or
   * free text.
   * @returns an error message, or undefined when the answer was accepted.
   */
  answerQuestion(ref: string, choices: readonly string[]): string | undefined
  /** Withdraw the adapter and listeners. */
  dispose(): void
}

interface PendingApproval {
  readonly kind: 'approval'
  readonly view: ApprovalView
  readonly settle: (outcome: ApprovalOutcome) => void
}

interface PendingQuestion {
  readonly kind: 'question'
  readonly view: QuestionView
  readonly items: readonly AskUserQuestionItem[]
  readonly settle: (answer: AskUserQuestionAnswer) => void
}

type Pending = PendingApproval | PendingQuestion

interface PendingDelivery {
  readonly resolve: (answer: unknown) => void
  readonly signal: AbortSignal | undefined
  readonly onAbort: () => void
}

/** Abort reason the gateway client uses when the host cancels one forwarded event. */
const HOST_CANCELLED = 'Remote event was cancelled by the Host'

/**
 * Register the answering side for one Session.
 * @param ctx - client Context of an `interactions=answer` connection.
 * @param sessionId - the followed Session.
 * @param report - receives every state change.
 * @param options - `answer: false` registers nothing.
 * @returns the queue the input loop answers through.
 */
export function installInteractions(ctx: Context, sessionId: SessionId, report: InteractionReporter, options: { readonly answer: boolean }): InteractionQueue {
  const pending = new Map<string, Pending>()
  const known = new Map<string, string>()
  const deliveries = new Map<string, Set<PendingDelivery>>()
  const settleByRef = new Map<string, (answer: unknown) => void>()
  const counters = { approval: 0, question: 0 }
  const disposers: (() => void)[] = []

  const refFor = (kind: 'approval' | 'question', key: string, deduplicate: boolean): string => {
    const identity = `${kind}\0${key}`
    const existing = known.get(identity)
    if (existing !== undefined && (!pending.has(existing) || deduplicate || (deliveries.get(existing)?.size ?? 0) === 0)) return existing
    counters[kind] += 1
    const ref = `${kind === 'approval' ? 'a' : 'q'}${String(counters[kind])}`
    known.set(identity, ref)
    return ref
  }

  /**
   * Queue one forwarded request until the person answers it or the host withdraws it.
   * @param item - builds the pending entry from its `ref` and the function that settles the host's request.
   */
  const enqueue = <Answer>(
    kind: 'approval' | 'question',
    key: string,
    deduplicate: boolean,
    signal: AbortSignal | undefined,
    item: (ref: string, settle: (answer: Answer) => void) => Pending,
    cancelAnswer: Answer,
  ): Promise<Answer> => {
    const ref = refFor(kind, key, deduplicate)
    let entry = pending.get(ref)
    if (entry === undefined) {
      let created: Pending
      const settle = (answer: unknown): void => {
        if (pending.get(ref) !== created) return
        pending.delete(ref)
        settleByRef.delete(ref)
        const active = deliveries.get(ref)
        deliveries.delete(ref)
        for (const delivery of active ?? []) {
          delivery.signal?.removeEventListener('abort', delivery.onAbort)
          delivery.resolve(answer)
        }
      }
      created = item(ref, answer => { settle(answer) })
      pending.set(ref, created)
      settleByRef.set(ref, settle)
      entry = created
    }

    return new Promise<Answer>((resolve) => {
      const active = deliveries.get(ref) ?? new Set<PendingDelivery>()
      const wasActive = active.size > 0
      deliveries.set(ref, active)
      let delivery: PendingDelivery
      const onAbort = (): void => {
        const message = signal?.reason instanceof Error ? signal.reason.message : String(signal?.reason)
        if (message.includes(HOST_CANCELLED)) {
          report({ ...entry.view, state: 'withdrawn' })
          settleByRef.get(ref)?.(cancelAnswer)
          return
        }
        if (!active.delete(delivery)) return
        signal?.removeEventListener('abort', onAbort)
        resolve(cancelAnswer)
        if (active.size === 0) {
          deliveries.delete(ref)
          if (pending.get(ref) === entry) {
            pending.delete(ref)
            settleByRef.delete(ref)
            report({ ...entry.view, state: 'interrupted' })
          }
        }
      }
      delivery = { resolve: answer => { resolve(answer as Answer) }, signal, onAbort }
      active.add(delivery)
      signal?.addEventListener('abort', onAbort, { once: true })
      if (signal?.aborted === true) onAbort()
      else if (!wasActive) report(entry.view)
    })
  }

  if (options.answer) {
    const sessionCtx = ctx.extend()
    disposers.push(ctx.typert.contexts.registerClient('agent', {
      identity: candidate => candidate === sessionCtx ? sessionId : undefined,
      resolve: id => id === sessionId ? sessionCtx : undefined,
    }))
    disposers.push(sessionCtx.remote.$on('approval/request', request => enqueue<ApprovalOutcome>(
      'approval',
      request.requestId ?? [request.toolName, request.callId ?? '', request.reason ?? ''].join('\0'),
      request.requestId !== undefined,
      request.signal,
      (ref, settle) => ({
        kind: 'approval',
        settle,
        view: {
          type: 'approval', ref, tool: request.toolName, state: 'pending',
          ...request.requestId === undefined ? {} : { requestId: request.requestId },
          ...request.callId === undefined ? {} : { callId: request.callId },
          ...request.reason === undefined ? {} : { reason: request.displayReason?.en ?? request.reason },
        },
      }),
      'unavailable',
    )))
    disposers.push(sessionCtx.remote.$on('user-questions/request', request => enqueue<AskUserQuestionAnswer>(
      'question',
      request.requestId ?? request.questions.map(item => `${item.id}\0${item.question}`).join('\0'),
      request.requestId !== undefined,
      request.signal,
      (ref, settle) => ({
        kind: 'question',
        settle,
        items: request.questions,
        view: {
          type: 'question', ref, state: 'pending',
          ...request.requestId === undefined ? {} : { requestId: request.requestId },
          questions: request.questions.map(item => ({
            id: item.id,
            question: item.question,
            options: (item.options ?? []).map(option => option.label),
            multiSelect: item.multiSelect === true,
          })),
        },
      }),
      { answers: [] },
    )))
  }

  return {
    pending: () => [...pending.keys()].filter(ref => (deliveries.get(ref)?.size ?? 0) > 0),
    view: ref => (deliveries.get(ref)?.size ?? 0) > 0 ? pending.get(ref)?.view : undefined,
    answerApproval(ref, allow) {
      const item = pending.get(ref)
      if (item?.kind !== 'approval' || (deliveries.get(ref)?.size ?? 0) === 0) return false
      const outcome = allow ? 'allowed-once' : 'rejected'
      item.settle(outcome)
      report({ ...item.view, state: 'answered', outcome })
      return true
    },
    settleApproval(requestId, outcome) {
      const entry = [...pending.values()].find(item => item.kind === 'approval' && item.view.requestId === requestId)
      if (entry?.kind !== 'approval') return false
      entry.settle(outcome)
      return true
    },
    answerQuestion(ref, choices) {
      const item = pending.get(ref)
      if (item?.kind !== 'question' || (deliveries.get(ref)?.size ?? 0) === 0) return `no pending question ${ref}`
      if (choices.length !== item.items.length) return `question ${ref} has ${String(item.items.length)} part(s); separate answers with ';'`
      const answers = []
      for (const [index, question] of item.items.entries()) {
        const parsed = parseChoice(question, choices[index] ?? '')
        if (typeof parsed === 'string') return `part ${String(index + 1)}: ${parsed}`
        answers.push(parsed)
      }
      item.settle({ answers })
      report({ ...item.view, state: 'answered' })
      return undefined
    },
    dispose() {
      for (const dispose of disposers.splice(0).reverse()) dispose()
    },
  }
}

/**
 * Parse one answer: option numbers (one, or several comma-separated for a multi-select question) or free text.
 * @returns the answer item, or an error message.
 */
function parseChoice(question: AskUserQuestionItem, raw: string): AskUserQuestionAnswer['answers'][number] | string {
  const text = raw.trim()
  const labels = (question.options ?? []).map(option => option.label)
  // Option numbers are comma-separated digits; split instead of matching a repeated pattern, so the cost stays linear.
  const parts = text.split(',').map(part => part.trim())
  if (labels.length > 0 && parts.every(part => part !== '' && [...part].every(char => char >= '0' && char <= '9'))) {
    const numbers = parts.map(Number)
    if (numbers.some(number => number < 1 || number > labels.length)) return `choose between 1 and ${String(labels.length)}`
    if (numbers.length > 1 && question.multiSelect !== true) return 'this part takes one choice'
    return { id: question.id, selected: [...new Set(numbers)].map(number => labels[number - 1] as string) }
  }
  if (text === '') return 'an empty answer'
  return { id: question.id, selected: [], custom: text }
}
