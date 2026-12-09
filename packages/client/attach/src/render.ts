/**
 * Responsibilities: Write attach output events as newline-delimited JSON or as readable text lines.
 * Contracts: `AttachEvent` is the run-event vocabulary of `@game-agent/session-run-events` (identical to
 *   `--profile headless --json`) plus events only an attached client has: `session`, `user`, `status` phases
 *   `attached`, `reconnecting`, `reconnected`, and `gap`, `approval`, `question`, and `error`. JSON mode writes one
 *   bounded line per event. Text mode writes fixed prefixes, indents continuation lines, never emits color or cursor
 *   codes, and prints only the status and length of a tool result.
 * Constraints: The writer is synchronous over a `write(chunk)` sink, so output order is event order.
 */
import { boundJsonLine, type RunEvent } from '@game-agent/session-run-events'

type ApprovalAuditEvent = Extract<RunEvent, { readonly type: 'approval' }>

/** A pending or settled approval as the terminal shows it. */
export interface ApprovalView {
  readonly type: 'approval'
  readonly requestId?: string
  /** Short handle the user types to answer, such as `a1`. */
  readonly ref: string
  readonly tool: string
  readonly callId?: string
  readonly reason?: string
  readonly state: 'pending' | 'answered' | 'withdrawn' | 'interrupted'
  readonly outcome?: 'allowed-once' | 'rejected'
}

/** One question batch as the terminal shows it. */
export interface QuestionView {
  readonly type: 'question'
  readonly requestId?: string
  readonly ref: string
  readonly questions: readonly {
    readonly id: string
    readonly question: string
    readonly options: readonly string[]
    readonly multiSelect: boolean
  }[]
  readonly state: 'pending' | 'answered' | 'withdrawn' | 'interrupted'
}

/** Every event the attach client writes. */
export type AttachEvent =
  | RunEvent
  | { readonly type: 'session'; readonly sessionId: string; readonly cwd?: string }
  | { readonly type: 'user'; readonly text: string }
  | { readonly type: 'status'; readonly phase: 'attached' | 'reconnected'; readonly cursor: number }
  | { readonly type: 'status'; readonly phase: 'reconnecting' }
  | { readonly type: 'status'; readonly phase: 'gap'; readonly afterSeq: number; readonly beforeSeq: number }
  | ApprovalView
  | QuestionView
  | { readonly type: 'error'; readonly message: string }

/** A sink that accepts text chunks. */
export interface TextSink {
  write(chunk: string): unknown
}

/** Writes attach events in one output format. */
export interface AttachWriter {
  write(event: AttachEvent): void
}

const TERMINAL_CONTROL = /[\u0000-\u001f\u007f-\u009f]/g

function visibleTerminalText(text: string): string {
  return text.replace(TERMINAL_CONTROL, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`)
}

/**
 * Create a writer.
 * @param sink - standard output.
 * @param format - `'json'` for one bounded JSON object per line, `'text'` for readable lines.
 * @returns the writer.
 */
export function createWriter(sink: TextSink, format: 'json' | 'text'): AttachWriter {
  if (format === 'json') return { write: event => { sink.write(`${boundJsonLine(event as unknown as Record<string, unknown>)}\n`) } }
  return { write: event => { for (const line of textLines(event)) sink.write(`${line}\n`) } }
}

const LABEL_WIDTH = 10

/** One labelled block: the label padded to a column, continuation lines indented under the text. */
function block(label: string, text: string): string[] {
  const indent = ' '.repeat(LABEL_WIDTH + 2)
  return text.split(/\r?\n/).map((line, index) => index === 0 ? `  ${label.padEnd(LABEL_WIDTH)}${line}` : `${indent}${line}`)
}

function compactJson(value: unknown): string {
  if (typeof value === 'string') return value
  const text = JSON.stringify(value) ?? String(value)
  return text.length > 200 ? `${text.slice(0, 197)}...` : text
}

function str(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : compactJson(value)
}

/**
 * The text lines of one event.
 * @param event - the event to show.
 * @returns zero or more lines without trailing newlines or active terminal control characters.
 */
export function textLines(event: AttachEvent): string[] {
  return formatTextLines(event).map(visibleTerminalText)
}

function formatTextLines(event: AttachEvent): string[] {
  switch (event.type) {
    case 'session':
      return [`session ${event.sessionId}${event.cwd === undefined ? '' : `  cwd ${event.cwd}`}`]
    case 'user':
      return block('user', event.text)
    case 'thinking':
      return block('thinking', event.text)
    case 'text':
      return block('text', event.text)
    case 'tool_call':
      return block('tool', `${str(event.tool)} ${compactJson(event.input)}`)
    case 'tool_result':
      return block('result', `${event.status === 'error' ? 'error' : 'ok'}  (${String(new TextEncoder().encode(event.result).length)} bytes)`)
    case 'approval':
      return event.state === 'asked' || event.state === 'decided'
        ? approvalAuditLines(event)
        : approvalLines(event)
    case 'question':
      return questionLines(event)
    case 'error':
      return [`error: ${event.message}`]
    case 'status':
      return statusLines(event)
  }
}

/** A turn-end reason as one word: the `kind` of the durable reason object, such as `completed`. */
function turnEndReason(reason: unknown): string {
  const kind = reason !== null && typeof reason === 'object' ? (reason as { kind?: unknown }).kind : reason
  return str(kind)
}

function statusLines(event: Extract<AttachEvent, { type: 'status' }>): string[] {
  switch (event.phase) {
    case 'turn_start': return [`turn ${str(event.turn)} >`]
    case 'turn_end': return [`turn ${str(event.turn)} < ${turnEndReason(event.reason)}`]
    case 'step_start':
    case 'step_end': return []
    case 'attached': return [`-- attached at #${String(event.cursor)} --`]
    case 'reconnecting': return ['-- connection lost, reconnecting --']
    case 'reconnected': return [`-- reconnected at #${String(event.cursor)} --`]
    case 'gap': return [`-- events #${String(event.afterSeq + 1)}..#${String(event.beforeSeq - 1)} not shown --`]
  }
}

function approvalLines(event: ApprovalView): string[] {
  switch (event.state) {
    case 'pending':
      return [`? approval [${event.ref}]  ${event.tool}${event.reason === undefined ? '' : `: ${event.reason}`}   answer: y ${event.ref} / n ${event.ref}`]
    case 'answered':
      return [`  approval [${event.ref}] ${event.outcome === 'allowed-once' ? 'approved' : 'rejected'}`]
    case 'withdrawn':
      return [`  approval [${event.ref}] settled elsewhere or by the host's deadline`]
    case 'interrupted':
      return [`  approval [${event.ref}] waits for the connection to return`]
  }
}

function approvalAuditLines(event: ApprovalAuditEvent): string[] {
  const id = event.id.slice(0, 8)
  if (event.state === 'asked') {
    return [`? approval [${id}]  ${event.tool}${event.reason === undefined ? '' : `: ${event.reason}`}   awaiting decision`]
  }
  return [`  approval [${id}] ${event.outcome}`]
}

function questionLines(event: QuestionView): string[] {
  switch (event.state) {
    case 'pending': {
      const lines = [`? question [${event.ref}]  answer: a ${event.ref} <choice>[; <choice>...]`]
      for (const [index, item] of event.questions.entries()) {
        lines.push(`  ${String(index + 1)}. ${item.question}${item.multiSelect ? '  (several: 1,3)' : ''}`)
        for (const [optionIndex, option] of item.options.entries()) lines.push(`       ${String(optionIndex + 1)}) ${option}`)
      }
      return lines
    }
    case 'answered':
      return [`  question [${event.ref}] answered`]
    case 'withdrawn':
      return [`  question [${event.ref}] settled elsewhere or by the host's deadline`]
    case 'interrupted':
      return [`  question [${event.ref}] waits for the connection to return`]
  }
}
