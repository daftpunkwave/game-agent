/**
 * Responsibilities: Execute exactly the source or artifact suites selected by a persisted change plan.
 * Contracts: Empty applicable lanes are reported; unexpected empty discovery and skipped mandatory cases fail.
 * Constraints: Uses the existing Vitest installation. Keyless lanes scrub model and external-runtime credentials.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readPlan } from '../plan/contracts.ts'
import { platformExclusion } from './suites.ts'
import type { Platform } from '../plan/contracts.ts'

interface TestReport {
  readonly numTotalTests?: number
  readonly numPendingTests?: number
  readonly testResults?: readonly { readonly name: string; readonly assertionResults: readonly { readonly status: string; readonly fullName?: string }[] }[]
}

/** Refuse a false-green artifact/integration result, allowing only explicitly optional MCP reference servers. */
export function reportProblems(report: TestReport, files: readonly string[], strict: boolean): string[] {
  const problems: string[] = []
  if ((report.numTotalTests ?? 0) === 0) problems.push('The selected suites discovered no tests')
  const results = report.testResults ?? []
  for (const file of files) {
    if (!results.some((result) => result.name.replaceAll('\\', '/').endsWith(file))) problems.push(`${file}: no test result was reported`)
  }
  if (strict) {
    for (const result of results) {
      // Existing source specs contain documented per-platform cases. Mandatory keyless E2E never skip wholesale.
      if (!result.name.endsWith('.e2e.ts')) continue
      for (const assertion of result.assertionResults) {
        if (!['pending', 'skipped', 'todo'].includes(assertion.status)) continue
        const optionalReference = result.name.replaceAll('\\', '/').endsWith('packages/mcp/mcp-client/tests/mcp-client.e2e.ts')
          && /server-everything|server-filesystem/.test(assertion.fullName ?? '')
        if (!optionalReference) problems.push(`${result.name}: mandatory case skipped: ${assertion.fullName ?? '(unnamed)'}`)
      }
    }
  }
  return problems
}

/** Source children need the same export condition as Vitest; artifact children must never inherit it. */
export function suiteEnvironment(lane: 'source' | 'integration' | 'artifacts', coverage: boolean, environment: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = { ...environment }
  for (const name of ['NODE_OPTIONS', 'MODEL_API_KEY', 'MODEL_BASE_URL', 'GAME_AGENT_MCP_REFERENCE_BIN', 'GAME_AGENT_PACKAGED_RUNTIME', 'GAME_AGENT_AUTO_REVIEW_CERTIFICATION']) delete env[name]
  if (lane === 'source') env.NODE_OPTIONS = '--conditions=@game-agent/source'
  if (lane !== 'source') env.MODEL_BASE_URL = 'http://127.0.0.1:9/'
  env.GAME_AGENT_COVERAGE = coverage ? 'true' : 'false'
  return env
}

/** Run one lane on the current platform; return its actual command exit code. */
export function runSuites(planPath: string, lane: 'source' | 'integration' | 'artifacts', root = process.cwd()): number {
  const plan = readPlan(planPath)
  const platform: Platform = process.platform === 'win32' ? 'windows' : 'linux'
  const files = (lane === 'source' ? plan.source : plan[lane][platform]).filter((file) => platformExclusion(file, platform, process.env.GITHUB_ACTIONS === 'true') === undefined)
  if (files.length === 0) {
    process.stdout.write(`${lane}: no applicable suites on ${platform}\n`)
    return 0
  }
  const directory = mkdtempSync(join(tmpdir(), 'game-agent-check-report-'))
  const reportPath = join(directory, 'report.json')
  // Full coverage has its own approved command; fast preflight never collects a partial report.
  const env = suiteEnvironment(lane, false)
  try {
    env.GAME_AGENT_CHECK_PLAN = resolve(planPath)
    env.GAME_AGENT_CHECK_LANE = lane
    const result = spawnSync(process.execPath, [resolve(root, 'node_modules/vitest/vitest.mjs'), 'run', '--config', 'scripts/check/source/selected.config.ts',
      '--reporter=default', '--reporter=json', '--outputFile.json', reportPath, ...(lane === 'source' ? ['--bail=1'] : [])], {
      cwd: root, env, stdio: 'inherit', timeout: 20 * 60_000,
    })
    if (result.error !== undefined) throw result.error
    if (result.status !== 0) return result.status ?? 1
    const report = JSON.parse(readFileSync(reportPath, 'utf8')) as TestReport
    const problems = reportProblems(report, files, lane !== 'source')
    for (const problem of problems) process.stderr.write(`${problem}\n`)
    return problems.length === 0 ? 0 : 1
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const [lane, planPath, ...extra] = process.argv.slice(2)
  if (!['source', 'integration', 'artifacts'].includes(lane ?? '') || planPath === undefined || extra.length > 0) throw new Error('Usage: run.ts <source|integration|artifacts> <plan.json>')
  process.exitCode = runSuites(planPath, lane as 'source' | 'integration' | 'artifacts')
}
