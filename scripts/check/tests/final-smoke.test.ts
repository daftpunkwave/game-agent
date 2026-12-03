/**
 * Responsibilities: node:test (final-smoke): JSON assertions; child_process exit/timeout/environment contracts; export conditions.
 * Contracts: self-contained CLI fixtures; simulatedHours=1; steps=12; intent.accepted>=1; intent.rejected=0; city whitelist.
 * Constraints: node: built-ins only; network/model=off; repository source/Git/dependencies=unchanged.
 */
import { deepEqual, equal, ifError, match, throws } from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { pathToFileURL } from 'node:url'
import { assertCompiledResolution } from '../../check-smoke.ts'
import { assertSimulationOutput, runFinalSmoke, smokeEnvironment } from '../artifacts/final-smoke.ts'

const ROOT = resolve(import.meta.dirname, '../../..')

function simulationFixture() {
  return {
    summary: {
      simulatedHours: 1,
      steps: 12,
      decisions: 1,
      openIntents: 0,
      counts: { 'intent.accepted': 1 },
      city: { 'city.food': 75, 'city.wood': 35, 'city.farmLevel': 2, 'city.upgradeCost': 100, 'city.upgrading': false },
    },
    trace: [{ at: 1767225600000, agentId: 'sim-agent', category: 'intent', name: 'intent.accepted', tags: ['spending'], detail: { state: 'accepted' } }],
  }
}

function scratchDirectory(context: TestContext): string {
  const root = mkdtempSync(join(tmpdir(), 'game-agent-final-smoke-'))
  context.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

function cliFixture(context: TestContext, source: string): string {
  const root = scratchDirectory(context)
  const directory = join(root, 'apps/cli/lib')
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, 'main.js'), source)
  return root
}

function emitSimulation(): string {
  return `process.stdout.write(${JSON.stringify(JSON.stringify(simulationFixture()))})`
}

test('accepts the complete simulation contract without mutating the output', () => {
  const output = simulationFixture()
  assertSimulationOutput(output)
  deepEqual(output, simulationFixture())
})

test('rejects an incorrect duration or step count, including numeric strings', () => {
  const output = simulationFixture()
  for (const steps of [0, 11, 13, '12', null]) {
    throws(() => assertSimulationOutput({ ...output, summary: { ...output.summary, steps } }), /exactly 12/)
  }
  for (const simulatedHours of [0, 2, '1', null]) {
    throws(() => assertSimulationOutput({ ...output, summary: { ...output.summary, simulatedHours } }), /exactly one hour/)
  }
})

test('rejects missing, zero, or malformed accepted-intent counts', () => {
  const output = simulationFixture()
  throws(() => assertSimulationOutput({ ...output, summary: { ...output.summary, counts: {} } }), /at least one intent/)
  for (const count of [0, -1, 0.5, '1', null, NaN, Infinity]) {
    throws(() => assertSimulationOutput({ ...output, summary: { ...output.summary, counts: { 'intent.accepted': count } } }))
  }
})

test('rejects rejected intents and invalid outcome counts', () => {
  const output = simulationFixture()
  for (const count of [1, -1, 0.5, '0', null]) {
    throws(() => assertSimulationOutput({ ...output, summary: { ...output.summary, counts: { ...output.summary.counts, 'intent.rejected': count } } }))
  }
})

test('requires exactly the visible city whitelist, not a subset or hidden fields', () => {
  const output = simulationFixture()
  for (const city of [{ ...output.summary.city, 'city.hiddenArmy': 9000 }, {}, { 'city.food': 75 }, null, []]) {
    throws(() => assertSimulationOutput({ ...output, summary: { ...output.summary, city } }))
  }
})

test('rejects malformed JSON object and trace shapes', () => {
  const output = simulationFixture()
  for (const value of [null, [], {}, { ...output, summary: null }, { ...output, trace: null }, { ...output, trace: [null] }, { ...output, trace: [{}] }]) {
    throws(() => assertSimulationOutput(value))
  }
})

test('cross-checks accepted and rejected trace records instead of trusting the summary alone', () => {
  const output = simulationFixture()
  throws(() => assertSimulationOutput({ ...output, trace: [] }), /Accepted trace records/)
  throws(() => assertSimulationOutput({ ...output, summary: { ...output.summary, counts: { 'intent.accepted': 2 } } }), /Accepted trace records/)
  throws(() => assertSimulationOutput({ ...output, trace: [...output.trace, { category: 'intent', name: 'intent.rejected' }] }), /trace must not contain a rejected/)
})

test('scrubs source resolution, arbitrary credentials, models, and proxies without changing the ambient environment', () => {
  const environment = {
    Path: 'system-path', SystemRoot: 'system-root', HOME: 'home', TMPDIR: 'scratch',
    NODE_OPTIONS: '--conditions=@game-agent/source --import tsx/esm', node_options: '--require preload.cjs',
    TSX_TSCONFIG_PATH: 'tsconfig.json', TS_NODE_COMPILER_OPTIONS: '{}', MODEL_API_KEY: 'fixture-only',
    OPENAI_API_KEY: 'fixture-only', ANTHROPIC_API_KEY: 'fixture-only', HTTPS_PROXY: 'fixture-only',
    https_proxy: 'fixture-only', NODE_USE_ENV_PROXY: '1', GAME_AGENT_PROFILE: 'fixture-only', CUSTOM_SECRET: 'fixture-only',
  }
  const before = { ...environment }
  deepEqual(smokeEnvironment(environment), { Path: 'system-path', SystemRoot: 'system-root', HOME: 'home', TMPDIR: 'scratch' })
  deepEqual(environment, before)
})

test('runs the exact compiled CLI command twice with no inherited Node flags or model environment', (context) => {
  const names = ['NODE_OPTIONS', 'TSX_TSCONFIG_PATH', 'TS_NODE_COMPILER_OPTIONS', 'MODEL_API_KEY', 'MODEL_BASE_URL', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'HTTPS_PROXY', 'ALL_PROXY', 'NODE_USE_ENV_PROXY', 'GAME_AGENT_PACKAGED_RUNTIME', 'CUSTOM_SECRET']
  const root = cliFixture(context, [
    "const assert = require('node:assert/strict')",
    'assert.deepEqual(process.execArgv, [])',
    `assert.deepEqual(process.argv.slice(2), ${JSON.stringify(['simulate', '--tree', 'examples/simulated-farm/tree.json', '--hours', '1', '--step-minutes', '5', '--seed', '1', '--json'])})`,
    `for (const name of ${JSON.stringify(names)}) assert.equal(process.env[name], undefined)`,
    emitSimulation(),
  ].join('\n'))
  const environment = { ...process.env, ...Object.fromEntries(names.map((name) => [name, 'fixture-only'])) }
  environment.NODE_OPTIONS = '--conditions=@game-agent/source --import tsx/esm'
  const before = { ...environment }
  deepEqual(runFinalSmoke(root, { env: environment }), simulationFixture())
  deepEqual(environment, before)
})

test('fails on a missing compiled CLI instead of skipping verification', (context) => {
  throws(() => runFinalSmoke(scratchDirectory(context)), /apps\/cli\/lib\/main\.js: not built/)
})

test('cannot substitute a source export for a missing compiled dependency', (context) => {
  const root = cliFixture(context, [
    "const assert = require('node:assert/strict')",
    "assert.equal(require('@game-agent/smoke-fixture'), 'compiled')",
    emitSimulation(),
  ].join('\n'))
  const dependency = join(root, 'node_modules/@game-agent/smoke-fixture')
  mkdirSync(dependency, { recursive: true })
  writeFileSync(join(dependency, 'package.json'), JSON.stringify({
    name: '@game-agent/smoke-fixture', exports: { '@game-agent/source': './source.cjs', default: './compiled.cjs' },
  }))
  writeFileSync(join(dependency, 'source.cjs'), "module.exports = 'source'\n")
  const env = { ...process.env, NODE_OPTIONS: '--conditions=@game-agent/source' }
  throws(() => runFinalSmoke(root, { env }), /exit code 1/)
  writeFileSync(join(dependency, 'compiled.cjs'), "module.exports = 'compiled'\n")
  deepEqual(runFinalSmoke(root, { env }), simulationFixture())
})

test('fails on a nonzero natural exit even when stdout contains a valid simulation', (context) => {
  const root = cliFixture(context, `${emitSimulation()}\nprocess.stderr.write('fixture failure\\n')\nprocess.exitCode = 7`)
  throws(() => runFinalSmoke(root), /exit code 7: fixture failure/)
})

test('fails on malformed or empty JSON from a child that exits zero', (context) => {
  for (const source of ["process.stdout.write('not JSON')", 'process.exitCode = 0']) {
    throws(() => runFinalSmoke(cliFixture(context, source)), SyntaxError)
  }
})

test('fails on valid JSON that violates the smoke assertions', (context) => {
  const output = simulationFixture()
  output.summary.steps = 11
  const root = cliFixture(context, `process.stdout.write(${JSON.stringify(JSON.stringify(output))})`)
  throws(() => runFinalSmoke(root), /exactly 12/)
})

test('kills a timed-out child rather than accepting already-emitted valid output', (context) => {
  const root = cliFixture(context, `${emitSimulation()}\nsetInterval(() => {}, 1000)`)
  throws(() => runFinalSmoke(root, { timeoutMs: 500 }), /timed out after 500ms/)
})

test('rejects a disabled or invalid child timeout', (context) => {
  const root = cliFixture(context, emitSimulation())
  for (const timeoutMs of [0, -1, 0.5, NaN, Infinity]) {
    throws(() => runFinalSmoke(root, { timeoutMs }), /positive integer/)
  }
})

test('fails when child output exceeds the bounded buffer', (context) => {
  const root = cliFixture(context, "process.stdout.write('x'.repeat(2_097_152))")
  throws(() => runFinalSmoke(root), /ENOBUFS/)
})

test('rejects nondeterministic output across two otherwise valid runs', (context) => {
  const root = cliFixture(context, [
    "const fs = require('node:fs')",
    "const counter = require('node:path').join(__dirname, 'runs.txt')",
    "const runs = fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) : 0",
    "fs.writeFileSync(counter, String(runs + 1))",
    `const output = ${JSON.stringify(simulationFixture())}`,
    'output.trace[0].detail.run = runs + 1',
    'process.stdout.write(JSON.stringify(output))',
  ].join('\n'))
  throws(() => runFinalSmoke(root), /deterministic across two runs/)
})

test('the export smoke accepts only plain Node resolution and rejects source or loader injection', () => {
  assertCompiledResolution([], {})
  assertCompiledResolution(['--max-old-space-size=1024'], { NODE_OPTIONS: '  ' })
  for (const args of [
    ['--conditions=@game-agent/source'], ['--conditions', '@game-agent/source'], ['-C@game-agent/source'], ['-C', '@game-agent/source'],
    ['--import', 'tsx/esm'], ['--import=tsx/esm'], ['--loader', 'tsx'], ['--experimental-loader=tsx'],
    ['--require', 'preload.cjs'], ['-rpreload.cjs'], ['--experimental-config-file=node-config.json'], ['--experimental-default-config-file'],
  ]) {
    throws(() => assertCompiledResolution(args, {}), /plain Node without resolution flag/)
  }
  for (const env of [{ NODE_OPTIONS: '--conditions=@game-agent/source' }, { node_options: '--import tsx/esm' }, { TSX_TSCONFIG_PATH: 'tsconfig.json' }, { TS_NODE_COMPILER_OPTIONS: '{}' }]) {
    throws(() => assertCompiledResolution([], env), /plain Node without/)
  }
})

test('the export smoke rejects source resolution before reporting any successful imports', (context) => {
  const root = cliFixture(context, emitSimulation())
  for (const [args, env] of [
    [['--conditions=@game-agent/source'], smokeEnvironment(process.env)],
    [[], { ...smokeEnvironment(process.env), NODE_OPTIONS: '--conditions=@game-agent/source' }],
  ] as const) {
    const result = spawnSync(process.execPath, [...args, join(ROOT, 'scripts/check-smoke.ts')], { cwd: root, env, encoding: 'utf8', timeout: 5_000, killSignal: 'SIGKILL' })
    ifError(result.error)
    equal(result.status, 1)
    equal(result.stdout, '')
    match(result.stderr, /check:smoke requires plain Node without/)
  }
})

test('importing smoke modules performs no checks and creates no files', (context) => {
  const root = scratchDirectory(context)
  const source = ['scripts/check-smoke.ts', 'scripts/check/artifacts/final-smoke.ts']
    .map((path) => `await import(${JSON.stringify(pathToFileURL(join(ROOT, path)).href)})`).join('\n')
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', source], { cwd: root, env: smokeEnvironment(process.env), encoding: 'utf8', timeout: 5_000, killSignal: 'SIGKILL' })
  ifError(result.error)
  equal(result.status, 0, result.stderr)
  equal(result.stdout, '')
  equal(result.stderr, '')
  deepEqual(readdirSync(root), [])
})
