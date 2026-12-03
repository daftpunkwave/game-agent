/**
 * Responsibilities: `apps/cli/lib/main.js simulate --json`: compiled-CLI smoke.
 * Contracts: Node.js; simulatedHours=1; steps=12; intent.accepted>=1; intent.rejected=0; city whitelist; deterministic JSON.
 * Constraints: lib/ only; timeout=30_000ms; maxBuffer=1_048_576; NODE_OPTIONS/tsx/source conditions/model/proxy=off.
 */
import { deepEqual, equal, ok } from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { compareCodeUnits } from '../../../packages/kernel/kit/src/order.ts'

const SIMULATION_ARGS = ['simulate', '--tree', 'examples/simulated-farm/tree.json', '--hours', '1', '--step-minutes', '5', '--seed', '1', '--json'] as const
const CITY_FIELDS = ['city.farmLevel', 'city.food', 'city.upgradeCost', 'city.upgrading', 'city.wood'] as const
const SYSTEM_ENVIRONMENT = new Set(['PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ'])
const SMOKE_TIMEOUT_MS = 30_000
const MAX_OUTPUT_BYTES = 1_048_576

/** Structured JSON payload emitted by `game-agent simulate --json`. */
export interface SimulationOutput {
  readonly summary: {
    readonly simulatedHours: number
    readonly steps: number
    readonly counts: Readonly<Record<string, number>>
    readonly city: Readonly<Record<string, unknown>>
  }
  readonly trace: readonly { readonly category: string; readonly name: string }[]
}

function objectValue(value: unknown, name: string): Record<string, unknown> {
  ok(typeof value === 'object' && value !== null && !Array.isArray(value), `${name} must be an object`)
  return value as Record<string, unknown>
}

/** unknown -> SimulationOutput; steps/intents/city/trace -> AssertionError. */
export function assertSimulationOutput(value: unknown): asserts value is SimulationOutput {
  const output = objectValue(value, 'Simulation output')
  const summary = objectValue(output.summary, 'Simulation summary')
  const counts = objectValue(summary.counts, 'Intent counts')
  const city = objectValue(summary.city, 'Visible city')
  equal(summary.simulatedHours, 1, 'The simulation must cover exactly one hour')
  equal(summary.steps, 12, 'The simulation must execute exactly 12 five-minute steps')
  for (const [name, count] of Object.entries(counts)) {
    ok(typeof count === 'number' && Number.isSafeInteger(count) && count >= 0, `${name} must be a nonnegative integer count`)
  }
  ok(typeof counts['intent.accepted'] === 'number' && counts['intent.accepted'] >= 1, 'The simulation must accept at least one intent')
  equal(counts['intent.rejected'] ?? 0, 0, 'The simulation must not reject an intent')
  deepEqual(Object.keys(city).sort(compareCodeUnits), CITY_FIELDS, 'The city must expose exactly the simulated visibility whitelist')
  ok(Array.isArray(output.trace), 'Simulation trace must be an array')
  let accepted = 0
  let rejected = 0
  for (const value of output.trace) {
    const record = objectValue(value, 'Trace record')
    ok(typeof record.category === 'string' && typeof record.name === 'string', 'Trace records must include a category and name')
    if (record.category === 'intent' && record.name === 'intent.accepted') accepted += 1
    if (record.name === 'intent.rejected') rejected += 1
  }
  equal(accepted, counts['intent.accepted'], 'Accepted trace records must match the summary count')
  equal(rejected, 0, 'The trace must not contain a rejected intent')
}

/** ProcessEnv -> system environment; NODE_OPTIONS/tsx/source conditions/model/proxy -> undefined. */
export function smokeEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(environment).filter(([name]) => SYSTEM_ENVIRONMENT.has(name.toUpperCase())))
}

/** root + ProcessEnv -> two compiled CLI runs -> SimulationOutput | Error. */
export function runFinalSmoke(root = process.cwd(), options: { readonly timeoutMs?: number; readonly env?: NodeJS.ProcessEnv } = {}): SimulationOutput {
  const entry = resolve(root, 'apps/cli/lib/main.js')
  if (!existsSync(entry)) throw new Error('apps/cli/lib/main.js: not built; run `pnpm build` first')
  const timeoutMs = options.timeoutMs ?? SMOKE_TIMEOUT_MS
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new Error('Smoke timeout must be a positive integer in milliseconds')
  const env = smokeEnvironment(options.env ?? process.env)
  const run = (): SimulationOutput => {
    const result = spawnSync(process.execPath, [entry, ...SIMULATION_ARGS], {
      cwd: root, env, encoding: 'utf8', timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: MAX_OUTPUT_BYTES, windowsHide: true,
    })
    if (result.error !== undefined) {
      if ((result.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') throw new Error(`Compiled simulation timed out after ${timeoutMs}ms`, { cause: result.error })
      throw new Error(`Compiled simulation could not run: ${result.error.message}`, { cause: result.error })
    }
    if (result.signal !== null) throw new Error(`Compiled simulation did not exit naturally: signal ${result.signal}`)
    if (result.status !== 0) throw new Error(`Compiled simulation exit code ${String(result.status)}: ${(result.stderr || result.stdout).trim().slice(0, 2_000)}`)
    const output: unknown = JSON.parse(result.stdout)
    assertSimulationOutput(output)
    return output
  }
  const first = run()
  deepEqual(run(), first, 'Compiled simulation output must be deterministic across two runs')
  return first
}

if (import.meta.main) {
  try {
    const { summary } = runFinalSmoke()
    process.stdout.write(`final-smoke: compiled CLI completed ${summary.steps} steps, accepted ${summary.counts['intent.accepted']} intent(s), rejected none, exposed only whitelisted city fields, and exited 0 twice with deterministic output\n`)
  } catch (error) {
    process.stderr.write(`final-smoke: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
