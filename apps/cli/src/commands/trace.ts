/**
 * Responsibilities: Read local JSON Lines and present a single agent's timeline, measurements or first replay difference.
 * Contracts: A difference exits 1. Invalid input and missing agent evidence are usage errors, with no partial output.
 * Constraints: Bound both input size and record count. Only show projections from @game-agent/trace, never raw rows.
 */
import { open, realpath } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { isJsonObject } from '@game-agent/contracts'
import { evaluateTrace, firstTraceDifference, replayTrace, type ReplayStep, type TraceEvaluation, type TraceRecord } from '@game-agent/trace'
import { CliError, requireOption, type Output } from '../io.ts'

const MAX_BYTES = 16 * 1024 * 1024
const MAX_LINE_BYTES = 256 * 1024
const MAX_RECORDS = 100_000
const categories = new Set(['tick', 'intent', 'settlement', 'ingress', 'decision', 'operator', 'fault'])
const USAGE = 'usage: game-agent trace replay|report|diff --file <run.jsonl> --agent <id> [--against <candidate.jsonl> for diff] [--json]'

function isTraceRecord(value: unknown): value is TraceRecord {
  return isJsonObject(value) && Number.isFinite(value.at) && typeof value.agentId === 'string' && !!value.agentId.trim()
    && typeof value.category === 'string' && categories.has(value.category) && typeof value.name === 'string'
    && Array.isArray(value.tags) && value.tags.every(tag => typeof tag === 'string') && isJsonObject(value.detail)
}

async function readTrace(path: string, option: string, agentId: string): Promise<TraceRecord[]> {
  const records: TraceRecord[] = []
  let lineNumber = 0
  let count = 0
  try {
    const file = await open(await realpath(resolve(path)), 'r') // NOSONAR — the trace CLI intentionally accepts an operator-selected local file.
    try {
      const stat = await file.stat()
      if (!stat.isFile()) throw new CliError(`${option} must be a regular file`)
      if (stat.size > MAX_BYTES) throw new CliError(`${option} exceeds 16 MiB`)
      // Bound the read to the measured length even if a running simulation appends more events.
      if (stat.size > 0) {
        for await (const line of file.readLines({ end: stat.size - 1, autoClose: false })) {
          lineNumber++
          if (Buffer.byteLength(line) > MAX_LINE_BYTES) throw new CliError(`${option} line ${lineNumber} exceeds 256 KiB`)
          if (!line.trim()) continue
          if (++count > MAX_RECORDS) throw new CliError(`${option} exceeds ${MAX_RECORDS} trace records`)
          let value: unknown
          try {
            value = JSON.parse(line)
          } catch {
            throw new CliError(`${option} line ${lineNumber} is not valid JSON`)
          }
          if (!isTraceRecord(value)) throw new CliError(`${option} line ${lineNumber} is not a trace record`)
          if (value.agentId === agentId) records.push(value)
        }
      }
    } finally {
      await file.close()
    }
  } catch (error) {
    if (error instanceof CliError) throw error
    throw new CliError(`Cannot read ${option} trace file`)
  }
  if (records.length === 0) throw new CliError(`${option} has no records for the selected agent`)
  return records
}

function formatStep(step: ReplayStep | null): string {
  if (step === null) return '(end of trace)'
  const { at, name, agentId: _agent, category: _category, ...fields } = step
  return [at, name, ...Object.entries(fields).map(([key, value]) => `${key}=${JSON.stringify(value)}`)].join('  ')
}

function printReport({ agentId, decisions, preemptions, goals, actions, resources }: TraceEvaluation, out: Output): void {
  const latency = ({ samples, meanMs, maxMs }: TraceEvaluation['decisions']['latency']) =>
    meanMs === null ? 'no samples' : `${meanMs.toFixed(1)} ms mean, ${maxMs} ms max (${samples} samples)`
  const rate = goals.fulfillmentRate === null ? 'unavailable' : `${(goals.fulfillmentRate * 100).toFixed(1)}%`
  const { inputTokens, outputTokens, cachedInputTokens } = decisions.usage
  out.line(`Agent ${JSON.stringify(agentId)}`)
  out.line(`Decisions  ${decisions.count} attempts, ${decisions.failed} failed, ${decisions.limited} limited. Latency  ${latency(decisions.latency)}`)
  out.line(`Tokens  ${inputTokens ?? '?'} input, ${outputTokens ?? '?'} output, ${cachedInputTokens ?? '?'} cached input. Incomplete usage  ${decisions.missingUsage}`)
  out.line(`Preemptions  ${preemptions.suspended} suspended, ${preemptions.unmatched} unmatched. Response  ${latency(preemptions.latency)}`)
  out.line(`Actions  ${Object.entries(actions).map(([key, value]) => `${key}=${value}`).join('  ')}`)
  out.line(`Goals  ${goals.completed} completed, ${goals.failed} failed, ${goals.open} open, ${goals.uncertain} uncertain, ${goals.unmatched} unmatched. Fulfillment  ${rate}`)
  out.line(`Intermediate goal steps completed  ${goals.progress}`)
  out.line(`Declared costs  ${JSON.stringify(resources.declared)}  Missing declarations  ${resources.missingCosts}`)
}

/** Inspect a recorded run without starting an agent or contacting the game. */
export async function traceCommand(argv: readonly string[], out: Output): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv], allowPositionals: true,
    options: { file: { type: 'string' }, agent: { type: 'string' }, against: { type: 'string' }, json: { type: 'boolean' } },
  })
  const [action] = positionals
  if (positionals.length !== 1 || (action !== 'replay' && action !== 'report' && action !== 'diff')) throw new CliError(USAGE)
  if (action !== 'diff' && values.against !== undefined) throw new CliError('--against is only valid with trace diff')
  const agentId = requireOption(values.agent, 'agent')
  const candidate = action === 'diff' ? requireOption(values.against, 'against') : undefined
  const records = await readTrace(requireOption(values.file, 'file'), '--file', agentId)
  if (candidate !== undefined) {
    const difference = firstTraceDifference(records, await readTrace(candidate, '--against', agentId), agentId)
    if (values.json) out.json({ agentId, match: difference === undefined, difference: difference ?? null })
    else if (difference === undefined) out.line('Projected timelines match')
    else {
      out.line(`First difference at index ${difference.index} (zero-based)`)
      out.line(`Expected  ${formatStep(difference.expected)}`)
      out.line(`Actual    ${formatStep(difference.actual)}`)
    }
    return difference === undefined ? 0 : 1
  }
  if (action === 'report') {
    const report = evaluateTrace(records, agentId)
    if (values.json) out.json(report)
    else printReport(report, out)
  } else {
    const timeline = replayTrace(records, agentId)
    if (values.json) out.json(timeline)
    else for (const step of timeline) out.line(formatStep(step))
  }
  return 0
}
