/**
 * Responsibilities: Run one attach session: resolve the access URL, connect, list or choose a Session, follow it,
 *   print its events, read input commands, and answer approvals and questions.
 * Contracts: `runAttach(args, io)` resolves to the process exit code (0, or the code of an `AttachError`) and never
 *   prints the launch token. Session events are projected with `@game-agent/session-run-events`, so `--json` output
 *   matches `--profile headless --json` for the shared event types. With `--exit-on-idle` the run ends once a turn
 *   ends with no approval or question pending and no message of this client still waiting to start; otherwise it
 *   ends on `/detach`, on the end of interactive input, or on `io.signal`. Input that is not interactive may end
 *   without ending the run. The host and the Session keep running after the client leaves.
 * Constraints: Runs under Node.js. Every side effect goes through `io`, so tests drive it without a terminal.
 * @module @game-agent/client-attach
 */
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { Readable } from 'node:stream'
import type { SessionRequestId, SessionSummary, SessionWireEvent } from '@game-agent/api-session-controller/types'
import { resolveGameAgentHome } from '@game-agent/home-paths'
import type { SessionId } from '@game-agent/session/types'
import { createRunEventProjector, type RunEvent } from '@game-agent/session-run-events'
import { remoteErrorOf } from '@game-agent/typert-protocol'
import type { AttachArgs } from './args.ts'
import { connectToHost, parseAccessUrl, redactToken, type AccessUrl, type HostConnection } from './connect.ts'
import { AttachError } from './errors.ts'
import { followSession } from './follow.ts'
import { installInteractions } from './interactions.ts'
import { createWriter, type ApprovalView, type AttachEvent, type TextSink } from './render.ts'
import { lastSessionCandidate, sessionListLine } from './session-list.ts'

export { ATTACH_USAGE, parseAttachArgs, type AttachArgs } from './args.ts'
export { AttachError, type AttachExitCode } from './errors.ts'
export { parseAccessUrl, redactToken } from './connect.ts'
export type { AttachEvent } from './render.ts'

/** Pace idempotent state reads while the Host or the durable follow delivery catches up. */
const STATE_RECONCILIATION_RETRY_MS = 500

/** Everything the run touches outside itself. */
export interface AttachIo {
  readonly stdin: Readable
  readonly stdout: TextSink
  readonly stderr: TextSink
  /** Environment variables (`GAME_AGENT_ATTACH_URL`, `GAME_AGENT_HOME`). */
  readonly env: Readonly<Record<string, string | undefined>>
  /** Whether standard input is a terminal a person types into. */
  readonly interactive: boolean
  /** Aborting ends the run as `/detach` does. */
  readonly signal?: AbortSignal
  /** Retry timing of the connection loop; tests shorten it. */
  readonly recovery?: { readonly backoffBaseMs?: number; readonly backoffFactor?: number; readonly backoffMaxMs?: number }
}

/** Read the access URL: command line, then environment, then the host's access file. */
async function resolveAccessUrl(args: AttachArgs, io: AttachIo): Promise<AccessUrl> {
  if (args.url !== undefined) return parseAccessUrl(args.url)
  const fromEnv = io.env['GAME_AGENT_ATTACH_URL']
  if (fromEnv !== undefined && fromEnv !== '') return parseAccessUrl(fromEnv)
  const file = join(resolveGameAgentHome(undefined, io.env), 'attach', `${args.profile}.url`)
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch {
    throw new AttachError(`no access URL: pass the URL the host printed, set GAME_AGENT_ATTACH_URL, or start the host so it writes ${file}`, 2)
  }
  return parseAccessUrl(text)
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function listSessions(host: HostConnection): Promise<SessionSummary[]> {
  const listed = await host.ctx.remote.session.list({})
  if (!listed.ok) throw new AttachError(`the host could not list sessions: ${listed.error.message}`, 3)
  return [...listed.value.items].filter(item => item.origin !== 'subagent').sort((a, b) => b.updatedAt - a.updatedAt)
}

function printList(items: readonly SessionSummary[], io: AttachIo, json: boolean): void {
  for (const item of items) {
    if (json) io.stdout.write(`${JSON.stringify(item)}\n`)
    else io.stdout.write(`${sessionListLine(item)}\n`)
  }
}

/** Choose the Session to follow from the options. */
async function chooseSession(host: HostConnection, args: AttachArgs): Promise<SessionId> {
  if (args.session !== undefined) return args.session as SessionId
  if (args.create) {
    const created = await host.ctx.remote.session.create({})
    if (!created.ok) throw new AttachError(`the host could not create a session: ${created.error.message}`, 3)
    return created.value.sessionId
  }
  const sessions = await listSessions(host)
  const latest = args.last ? lastSessionCandidate(sessions) : sessions[0]
  if (latest === undefined) {
    throw new AttachError(args.last
      ? 'the host has no eligible session for --last; use --session to choose one or --new to create one'
      : 'the host has no sessions; use --new to create one', 4)
  }
  return latest.sessionId
}

/** The text and prompt identity of a user-authored message, when the event carries one. */
function userMessage(event: SessionWireEvent): { readonly text?: string; readonly requestId?: SessionRequestId } | undefined {
  if (event.type !== 'user/message') return undefined
  const data = event.data as { source?: { kind?: unknown; rpcId?: unknown }; content?: unknown } | null
  if (data?.source?.kind !== 'user' || !Array.isArray(data.content)) return undefined
  const requestId = typeof data.source.rpcId === 'string' ? data.source.rpcId as SessionRequestId : undefined
  const text = data.content
    .map(block => block as { type?: unknown; text?: unknown } | null)
    .filter(block => block?.type === 'text' && typeof block.text === 'string')
    .map(block => block?.text as string)
    .join('')
  return { ...text === '' ? {} : { text }, ...requestId === undefined ? {} : { requestId } }
}

/**
 * Run one attach session.
 * @param args - parsed command line (not `--help`).
 * @param io - streams, environment, and cancellation.
 * @returns the process exit code.
 */
export async function runAttach(args: AttachArgs, io: AttachIo): Promise<number> {
  let access: AccessUrl | undefined
  try {
    access = await resolveAccessUrl(args, io)
    const interactions = args.answer && !args.list ? 'answer' : 'none'
    const host = await connectToHost(access, { interactions, ...io.recovery === undefined ? {} : { recovery: io.recovery } })
    try {
      if (args.list) {
        printList(await listSessions(host), io, args.json)
        return 0
      }
      return await attachSession(host, await chooseSession(host, args), args, io)
    } finally {
      await host.close()
    }
  } catch (error) {
    const code = error instanceof AttachError ? error.exitCode : 1
    const message = error instanceof AttachError ? error.message : `unexpected failure: ${describe(error)}`
    io.stderr.write(`game-agent attach: ${redactToken(message, access?.token)}\n`)
    return code
  }
}

/** Follow one Session until it is detached, idle (with `--exit-on-idle`), or lost. */
async function attachSession(host: HostConnection, sessionId: SessionId, args: AttachArgs, io: AttachIo): Promise<number> {
  const writer = createWriter(io.stdout, args.json ? 'json' : 'text')
  const write = (event: AttachEvent): void => { writer.write(event) }
  const projector = createRunEventProjector()
  const stop = new AbortController()
  let exitCode = 0
  const finish = (code: number): void => {
    if (stop.signal.aborted) return
    exitCode = code
    stop.abort()
  }
  io.signal?.addEventListener('abort', () => { finish(0) }, { once: true })

  // Prompt IDs distinguish this client's pending work from input sent by other clients.
  const promptsInFlight = new Set<SessionRequestId>()
  const reconciliationCandidates = new Set<SessionRequestId>()
  // Undefined preserves a claimed message whose turn identity was not delivered.
  const submittedTurnsAwaitingEnd = new Set<number | undefined>()
  let pendingInputLines = 0
  let inputLineRunning = false
  let detachRequested = false
  let detachTimer: ReturnType<typeof setTimeout> | undefined
  let pendingSessionMessages = 0
  let turnRunning = false
  let stateReconciliationPending = false
  let snapshotCursor = -1
  let runStartCursor = -1
  let latestEventSeq = -1
  let stateReadGeneration = 0
  let stateReadInFlight = false
  let stateRefreshRequested = false
  let stateReadAbort: AbortController | undefined
  let stateRetryTimer: ReturnType<typeof setTimeout> | undefined
  let stateFailureTimer: ReturnType<typeof setTimeout> | undefined
  let stateFailureReported = false
  let snapshotComplete = false
  let idleExitPending = false
  let exitOnIdleFailure = false
  let lastTurnCompleted: boolean | undefined
  let currentTurnHasSubmittedPrompt = false
  let currentTurnNumber: number | undefined
  let unidentifiedTurnGapped = false
  const approvalQueueStates = new Map<string, ApprovalView['state']>()
  const approvalCallStates = new Map<string, ApprovalView['state']>()
  const approvalCallIds = new Map<string, string>()
  const pendingApprovalAudits = new Map<string, Extract<RunEvent, { readonly type: 'approval'; readonly state: 'asked' }>>()
  const decidedApprovalAudits = new Map<string, Extract<RunEvent, { readonly type: 'approval'; readonly state: 'decided' }>['outcome']>()
  const clearApprovalCorrelation = (id: string): void => {
    const callId = approvalCallIds.get(id)
    if (callId !== undefined) approvalCallStates.delete(callId)
    approvalCallIds.delete(id)
    approvalQueueStates.delete(id)
    pendingApprovalAudits.delete(id)
    decidedApprovalAudits.delete(id)
  }
  const reportInteraction = (view: ApprovalView | Extract<AttachEvent, { readonly type: 'question' }>): void => {
    if (view.type !== 'approval' || view.requestId === undefined && view.callId === undefined) {
      write(view)
      return
    }
    const id = view.requestId
    if (id !== undefined) approvalQueueStates.set(id, view.state)
    if (view.callId !== undefined) approvalCallStates.set(view.callId, view.state)
    if (id === undefined && view.callId !== undefined) {
      const matches = [...pendingApprovalAudits.values()].filter(audit => audit.callId === view.callId)
      if (matches.length === 1) {
        const match = matches[0]
        if (match !== undefined) {
          approvalQueueStates.set(match.id, view.state)
          approvalCallIds.set(match.id, view.callId)
          approvalCallStates.delete(view.callId)
          pendingApprovalAudits.delete(match.id)
        }
      }
    } else if (id !== undefined) {
      if (view.callId !== undefined) approvalCallIds.set(id, view.callId)
      pendingApprovalAudits.delete(id)
    }
    const correlationId = id ?? (view.callId === undefined
      ? undefined
      : [...approvalCallIds].find(([, callId]) => callId === view.callId)?.[0])
    const decidedOutcome = correlationId === undefined ? undefined : decidedApprovalAudits.get(correlationId)
    if (correlationId !== undefined && decidedOutcome !== undefined) {
      queue.settleApproval(correlationId, decidedOutcome)
      clearApprovalCorrelation(correlationId)
      return
    }
    if (view.state === 'withdrawn' && (id !== undefined || view.callId !== undefined)) return
    write(view)
  }
  const queue = installInteractions(host.ctx, sessionId, reportInteraction, { answer: args.answer })
  const idle = (): boolean => !turnRunning && !stateReconciliationPending && pendingInputLines === 0
    && pendingSessionMessages === 0 && promptsInFlight.size === 0 && submittedTurnsAwaitingEnd.size === 0
    && queue.pending().length === 0
  const finishWhenIdle = (): void => {
    if (detachRequested || !args.exitOnIdle || !snapshotComplete || !idleExitPending || !idle()) return
    finish(exitOnIdleFailure || lastTurnCompleted !== true ? 1 : 0)
  }
  const failPrompt = (requestId: SessionRequestId): void => {
    promptsInFlight.delete(requestId)
    reconciliationCandidates.delete(requestId)
    exitOnIdleFailure = true
    idleExitPending = true
  }
  const failTurnConfirmation = (): void => {
    if (!exitOnIdleFailure) write({ type: 'error', message: 'could not confirm submitted turn completion' })
    submittedTurnsAwaitingEnd.clear()
    unidentifiedTurnGapped = false
    exitOnIdleFailure = true
    idleExitPending = true
  }
  const clearStateDeadline = (): void => {
    if (stateFailureTimer !== undefined) clearTimeout(stateFailureTimer)
    stateFailureTimer = undefined
    stateFailureReported = false
  }
  const armStateDeadline = (): void => {
    if (stateFailureTimer !== undefined) return
    stateFailureTimer = setTimeout(() => {
      stateFailureTimer = undefined
      stateReconciliationPending = false
      write({ type: 'error', message: `could not confirm pending messages within ${String(args.reconnectTimeoutSeconds)} s` })
      finish(1)
    }, args.reconnectTimeoutSeconds * 1000)
  }
  const retryStateFailure = (message: string, code?: string): boolean => {
    if (code === 'session/not-found' || code === 'gateway/bad-request'
      || code === 'gateway/arguments-invalid' || code === 'gateway/input-invalid') {
      stateReconciliationPending = false
      write({ type: 'error', message: `could not confirm pending messages: ${message}` })
      finish(code === 'session/not-found' ? 4 : 1)
      return false
    }
    if (!stateFailureReported) {
      stateFailureReported = true
      write({ type: 'error', message: `could not confirm pending messages: ${message}` })
    }
    return true
  }
  const reconcilePendingPrompts = async (): Promise<void> => {
    if (!args.exitOnIdle || !snapshotComplete || detachRequested || stop.signal.aborted) return
    if (stateReadInFlight) {
      stateRefreshRequested = true
      return
    }
    if (stateRetryTimer !== undefined) {
      clearTimeout(stateRetryTimer)
      stateRetryTimer = undefined
    }
    const generation = ++stateReadGeneration
    const readAbort = new AbortController()
    stateReadAbort = readAbort
    stateReadInFlight = true
    stateRefreshRequested = false
    stateReconciliationPending = true
    armStateDeadline()
    let retry = false
    try {
      const result = await host.ctx.remote.session.state({ sessionId }, AbortSignal.any([stop.signal, readAbort.signal]))
      if (generation !== stateReadGeneration || stop.signal.aborted) return
      if (!result.ok) {
        retry = retryStateFailure(result.error.message, result.error.code)
        return
      }
      clearStateDeadline()
      if (stateRefreshRequested) return
      const state = result.value
      // HTTP state can lead follow delivery; a stale sample can also miss newer queue changes.
      if (!snapshotComplete || state.cursor !== Math.max(latestEventSeq, snapshotCursor)) {
        retry = true
        return
      }
      turnRunning = state.running
      // A final turn record can precede Host idle convergence without another follow event.
      retry = state.running && idleExitPending
      pendingSessionMessages = state.queue?.filter(item => item.placement !== 'context').length ?? 0
      const queued = new Set(state.queue?.flatMap(item => item.rpcId === undefined ? [] : [item.rpcId]) ?? [])
      for (const requestId of [...reconciliationCandidates]) {
        if (!queued.has(requestId) && !state.running) failPrompt(requestId)
      }
      if (!state.running && submittedTurnsAwaitingEnd.size > 0) failTurnConfirmation()
    } catch (error: unknown) {
      if (generation !== stateReadGeneration || stop.signal.aborted) return
      retry = retryStateFailure(describe(error), remoteErrorOf(error)?.code)
    } finally {
      stateReadInFlight = false
      stateReadAbort = undefined
      if (generation !== stateReadGeneration && !stop.signal.aborted) clearStateDeadline()
      if (!stop.signal.aborted && snapshotComplete && stateRefreshRequested) {
        void reconcilePendingPrompts()
      } else if (generation === stateReadGeneration && !stop.signal.aborted) {
        if (retry) {
          stateRetryTimer = setTimeout(() => {
            stateRetryTimer = undefined
            void reconcilePendingPrompts()
          }, STATE_RECONCILIATION_RETRY_MS)
        } else {
          stateReconciliationPending = false
          finishWhenIdle()
        }
      }
    }
  }

  const follow = followSession(host.ctx, sessionId, {
    onAttached: ({ first, cursor, cwd }) => {
      snapshotCursor = cursor
      snapshotComplete = false
      stateReadGeneration += 1
      if (!stateReadInFlight) clearStateDeadline()
      stateReadAbort?.abort(new Error('attach replaced the follow snapshot'))
      if (first) runStartCursor = cursor
      if (first) write({ type: 'session', sessionId, ...cwd === undefined ? {} : { cwd } })
      write({ type: 'status', phase: first ? 'attached' : 'reconnected', cursor })
    },
    onSnapshot: () => {
      snapshotComplete = true
      void reconcilePendingPrompts()
    },
    onEvent: (event) => {
      latestEventSeq = Math.max(latestEventSeq, event.seq)
      const message = userMessage(event)
      if (message?.requestId !== undefined && promptsInFlight.delete(message.requestId)) {
        reconciliationCandidates.delete(message.requestId)
        currentTurnHasSubmittedPrompt = true
        submittedTurnsAwaitingEnd.add(currentTurnNumber)
      }
      if (message?.text !== undefined) write({ type: 'user', text: message.text })
      if (event.type === 'agent/inbox/spliced') {
        void reconcilePendingPrompts()
      }
      const isSnapshotEvent = event.seq <= snapshotCursor
      for (const runEvent of projector.project(event)) {
        if (runEvent.type === 'approval' && args.answer) {
          if (runEvent.state === 'asked') {
            const queuedState = approvalQueueStates.get(runEvent.id)
              ?? (runEvent.callId === undefined ? undefined : approvalCallStates.get(runEvent.callId))
            if (queuedState !== undefined) {
              approvalQueueStates.set(runEvent.id, queuedState)
              if (runEvent.callId !== undefined) {
                approvalCallIds.set(runEvent.id, runEvent.callId)
                approvalCallStates.delete(runEvent.callId)
              }
              pendingApprovalAudits.delete(runEvent.id)
              continue
            }
            if (runEvent.callId !== undefined) approvalCallIds.set(runEvent.id, runEvent.callId)
            pendingApprovalAudits.set(runEvent.id, runEvent)
            continue
          }
          const queuedState = approvalQueueStates.get(runEvent.id)
          const asked = pendingApprovalAudits.get(runEvent.id)
          pendingApprovalAudits.delete(runEvent.id)
          const settledPending = queue.settleApproval(runEvent.id, runEvent.outcome)
          if (queuedState === 'answered') {
            clearApprovalCorrelation(runEvent.id)
            continue
          }
          if (!settledPending && (queuedState === 'pending' || asked !== undefined)) {
            decidedApprovalAudits.set(runEvent.id, runEvent.outcome)
          }
          if (queuedState === undefined && asked !== undefined) write(asked)
          write(runEvent)
          if (settledPending || queuedState !== 'pending' && !(queuedState === undefined && asked !== undefined)) {
            clearApprovalCorrelation(runEvent.id)
          }
          continue
        }
        write(runEvent)
        if (runEvent.type !== 'status') continue
        if (runEvent.phase === 'turn_start') {
          // Follow cannot deliver a missing older end after this later start.
          if (submittedTurnsAwaitingEnd.size > 0) failTurnConfirmation()
          currentTurnHasSubmittedPrompt = false
          currentTurnNumber = typeof runEvent.turn === 'number' ? runEvent.turn : undefined
          if (!isSnapshotEvent) turnRunning = true
        } else if ((runEvent.phase === 'step_start' || runEvent.phase === 'step_end')
          && currentTurnNumber === undefined && typeof runEvent.turn === 'number') {
          const stepTurn = runEvent.turn
          const olderProof = [...submittedTurnsAwaitingEnd].some(turn => turn !== undefined && turn !== stepTurn)
          if (olderProof || unidentifiedTurnGapped) failTurnConfirmation()
          else if (submittedTurnsAwaitingEnd.delete(undefined)) submittedTurnsAwaitingEnd.add(stepTurn)
          currentTurnNumber = stepTurn
        } else if (runEvent.phase === 'turn_end') {
          if (typeof runEvent.turn === 'number') submittedTurnsAwaitingEnd.delete(runEvent.turn)
          if (!unidentifiedTurnGapped) submittedTurnsAwaitingEnd.delete(undefined)
          currentTurnNumber = undefined
          if (!isSnapshotEvent) turnRunning = false
          if (event.seq > runStartCursor || currentTurnHasSubmittedPrompt) {
            lastTurnCompleted = (runEvent.reason as { readonly kind?: unknown } | null)?.kind === 'completed'
            idleExitPending = true
          }
          currentTurnHasSubmittedPrompt = false
          void reconcilePendingPrompts()
          finishWhenIdle()
        }
      }
    },
    onGap: (afterSeq, beforeSeq) => {
      projector.markGap?.()
      snapshotComplete = false
      currentTurnNumber = undefined
      if (submittedTurnsAwaitingEnd.has(undefined)) unidentifiedTurnGapped = true
      write({ type: 'status', phase: 'gap', afterSeq, beforeSeq })
    },
    onInterrupted: () => { write({ type: 'status', phase: 'reconnecting' }) },
  }, { supervised: args.answer })
  follow.done.then(() => { finish(0) }, (error: unknown) => {
    const code = error instanceof AttachError ? error.exitCode : 1
    io.stderr.write(`game-agent attach: ${error instanceof AttachError ? error.message : `the follow stream failed: ${describe(error)}`}\n`)
    finish(code)
  })

  // Give up when the host rejects the token on a reconnect, or stays away longer than the reconnect timeout.
  let lostTimer: ReturnType<typeof setTimeout> | undefined
  const unwatch = host.connection.state.subscribe(() => {
    const state = host.connection.state.getSnapshot()
    if (state === 'rejected') {
      io.stderr.write('game-agent attach: the host rejected the token; it restarted or the URL is wrong\n')
      finish(3)
    } else if (state === 'connected') {
      if (lostTimer !== undefined) clearTimeout(lostTimer)
      lostTimer = undefined
    } else if (state !== undefined && lostTimer === undefined) {
      lostTimer = setTimeout(() => {
        io.stderr.write(`game-agent attach: the host has been unreachable for ${String(args.reconnectTimeoutSeconds)} s\n`)
        finish(5)
      }, args.reconnectTimeoutSeconds * 1000)
    }
  })

  const send = async (mode: 'queue' | 'steer', text: string): Promise<void> => {
    const requestId = randomUUID() as SessionRequestId
    if (args.exitOnIdle) {
      promptsInFlight.add(requestId)
    }
    try {
      const result = await host.ctx.remote.session.prompt({
        requestId, sessionId, mode, content: [{ type: 'text', text }],
      }, stop.signal)
      if (stop.signal.aborted) return
      // gateway/internal also represents lost carrier outcomes, so it cannot prove rejection.
      if (!result.ok && result.error.code !== 'gateway/internal') {
        failPrompt(requestId)
        write({ type: 'error', message: `message not sent: ${result.error.message}` })
        finishWhenIdle()
      } else {
        if (!result.ok) write({ type: 'error', message: `message submission not confirmed: ${result.error.message}` })
        if (promptsInFlight.has(requestId)) {
          reconciliationCandidates.add(requestId)
          void reconcilePendingPrompts()
        }
      }
    } catch (error: unknown) {
      if (stop.signal.aborted) return
      // A lost RPC response does not prove rejection; durable events and state settle admission.
      if (args.exitOnIdle && promptsInFlight.has(requestId)) {
        reconciliationCandidates.add(requestId)
        void reconcilePendingPrompts()
      }
      write({ type: 'error', message: `message submission not confirmed: ${describe(error)}` })
      finishWhenIdle()
    }
  }
  const handleLine = async (raw: string): Promise<void> => {
    if (stop.signal.aborted) return
    const line = raw.trim()
    if (line === '') return
    const [command = '', ref] = line.split(/\s+/)
    const tail = line.slice(command.length).trim()
    switch (command) {
      case '/cancel': {
        const result = await host.ctx.remote.session.cancel({ sessionId })
        if (stop.signal.aborted) return
        if (!result.ok) write({ type: 'error', message: `cancel failed: ${result.error.message}` })
        return
      }
      case '/steer':
        if (tail === '') write({ type: 'error', message: '/steer needs text' })
        else await send('steer', tail)
        return
      case '/pending':
        for (const pendingRef of queue.pending()) {
          const view = queue.view(pendingRef)
          if (view !== undefined) write(view)
        }
        return
      case 'y':
      case 'n': {
        const target = ref ?? queue.pending().find(candidate => candidate.startsWith('a'))
        if (target === undefined || !target.startsWith('a') || !queue.pending().includes(target)) break
        if (!queue.answerApproval(target, command === 'y')) write({ type: 'error', message: `no pending approval ${target}` })
        return
      }
      case 'a': {
        if (ref === undefined || !ref.startsWith('q') || !queue.pending().includes(ref)) break
        const problem = queue.answerQuestion(ref, tail.slice(ref.length).split(';').map(part => part.trim()))
        if (problem !== undefined) write({ type: 'error', message: problem })
        return
      }
      default:
        break
    }
    await send('queue', line)
  }
  const lines = createInterface({ input: io.stdin, terminal: false })
  let inputs = Promise.resolve()
  const requestDetach = (): void => {
    detachRequested = true
    stateReadGeneration += 1
    clearStateDeadline()
    stateReadAbort?.abort(new Error('attach requested detach'))
    if (stateRetryTimer !== undefined) {
      clearTimeout(stateRetryTimer)
      stateRetryTimer = undefined
    }
    if (inputLineRunning) {
      const queued = pendingInputLines - 1
      if (queued > 0) {
        write({ type: 'error', message: `detached before ${String(queued)} earlier input line(s) could run` })
        finish(1)
      } else {
        write({ type: 'error', message: 'detached with an input request still in flight; its outcome is unconfirmed' })
        finish(0)
      }
      return
    }
    if (pendingInputLines === 0) {
      finish(0)
      return
    }
    detachTimer = setTimeout(() => {
      write({ type: 'error', message: `detach timed out with ${String(pendingInputLines)} earlier input line(s) unfinished` })
      finish(1)
    }, args.reconnectTimeoutSeconds * 1000)
    void inputs.then(() => { finish(0) }, () => { finish(1) })
  }
  lines.on('line', (line) => {
    if (stop.signal.aborted || detachRequested) return
    const trimmed = line.trim()
    if (trimmed === '') return
    if (trimmed.split(/\s+/, 1)[0] === '/detach') {
      requestDetach()
      return
    }
    pendingInputLines += 1
    inputs = inputs.then(async () => {
      inputLineRunning = true
      try {
        await handleLine(line)
      } finally {
        inputLineRunning = false
      }
    }).catch((error: unknown) => {
      if (stop.signal.aborted) return
      write({ type: 'error', message: describe(error) })
      if (args.exitOnIdle) {
        exitOnIdleFailure = true
        idleExitPending = true
      }
    }).finally(() => {
      pendingInputLines -= 1
      finishWhenIdle()
    })
  })
  lines.once('close', () => { if (io.interactive) void inputs.then(() => { finish(0) }) })

  await new Promise<void>((resolve) => {
    if (stop.signal.aborted) resolve()
    else stop.signal.addEventListener('abort', () => { resolve() }, { once: true })
  })
  stateReadGeneration += 1
  if (stateRetryTimer !== undefined) clearTimeout(stateRetryTimer)
  if (stateFailureTimer !== undefined) clearTimeout(stateFailureTimer)
  if (detachTimer !== undefined) clearTimeout(detachTimer)
  if (lostTimer !== undefined) clearTimeout(lostTimer)
  unwatch()
  lines.close()
  // Non-cancellable input RPCs may still be pending; late results cannot delay detach.
  void inputs.catch(() => undefined)
  queue.dispose()
  await follow.stop()
  return exitCode
}
