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
import { createRunEventProjector } from '@game-agent/session-run-events'
import type { AttachArgs } from './args.ts'
import { connectToHost, parseAccessUrl, redactToken, type AccessUrl, type HostConnection } from './connect.ts'
import { AttachError } from './errors.ts'
import { followSession } from './follow.ts'
import { installInteractions } from './interactions.ts'
import { createWriter, type AttachEvent, type TextSink } from './render.ts'

export { ATTACH_USAGE, parseAttachArgs, type AttachArgs } from './args.ts'
export { AttachError, type AttachExitCode } from './errors.ts'
export { parseAccessUrl, redactToken } from './connect.ts'
export type { AttachEvent } from './render.ts'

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
    else io.stdout.write(`${item.sessionId}  ${item.running ? 'running' : 'idle   '}  ${new Date(item.updatedAt).toISOString()}  ${item.cwd ?? ''}\n`)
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
  const latest = (await listSessions(host))[0]
  if (latest === undefined) throw new AttachError('the host has no sessions; use --new to create one', 4)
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

  // Request IDs stay pending until their durable user messages appear in the followed stream.
  const promptsInFlight = new Set<SessionRequestId>()
  let turnRunning = false
  const queue = installInteractions(host.ctx, sessionId, write, { answer: args.answer })
  const idle = (): boolean => !turnRunning && promptsInFlight.size === 0 && queue.pending().length === 0

  const follow = followSession(host.ctx, sessionId, {
    onAttached: ({ first, cursor, cwd }) => {
      if (first) write({ type: 'session', sessionId, ...cwd === undefined ? {} : { cwd } })
      write({ type: 'status', phase: first ? 'attached' : 'reconnected', cursor })
    },
    onEvent: (event) => {
      const message = userMessage(event)
      if (message?.requestId !== undefined) promptsInFlight.delete(message.requestId)
      if (message?.text !== undefined) write({ type: 'user', text: message.text })
      for (const runEvent of projector.project(event)) {
        write(runEvent)
        if (runEvent.type !== 'status') continue
        if (runEvent.phase === 'turn_start') {
          turnRunning = true
        } else if (runEvent.phase === 'turn_end') {
          turnRunning = false
          if (args.exitOnIdle && idle()) {
            const completed = (runEvent.reason as { readonly kind?: unknown } | null)?.kind === 'completed'
            finish(completed ? 0 : 1)
          }
        }
      }
    },
    onGap: (afterSeq, beforeSeq) => { write({ type: 'status', phase: 'gap', afterSeq, beforeSeq }) },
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
    promptsInFlight.add(requestId)
    const result = await host.ctx.remote.session.prompt({
      requestId, sessionId, mode, content: [{ type: 'text', text }],
    })
    if (!result.ok) {
      promptsInFlight.delete(requestId)
      write({ type: 'error', message: `message not sent: ${result.error.message}` })
    }
  }
  const handleLine = async (raw: string): Promise<void> => {
    const line = raw.trim()
    if (line === '') return
    const [command = '', ref] = line.split(/\s+/)
    const tail = line.slice(command.length).trim()
    switch (command) {
      case '/detach':
        finish(0)
        return
      case '/cancel': {
        const result = await host.ctx.remote.session.cancel({ sessionId })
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
  lines.on('line', (line) => {
    inputs = inputs.then(() => handleLine(line)).catch((error: unknown) => { write({ type: 'error', message: describe(error) }) })
  })
  lines.once('close', () => { if (io.interactive) void inputs.then(() => { finish(0) }) })

  await new Promise<void>((resolve) => {
    if (stop.signal.aborted) resolve()
    else stop.signal.addEventListener('abort', () => { resolve() }, { once: true })
  })
  if (lostTimer !== undefined) clearTimeout(lostTimer)
  unwatch()
  lines.close()
  await inputs.catch(() => undefined)
  queue.dispose()
  await follow.stop()
  return exitCode
}
