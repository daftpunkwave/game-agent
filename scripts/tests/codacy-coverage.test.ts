/**
 * Responsibilities: Exercise the Vitest coverage flag, LCOV scope, and Codacy uploader guards.
 * Contracts: Runs a focused Vitest suite with temporary reports and exercises the upload script without a real token
 * or a network download.
 * Constraints: Run on demand with pnpm and Bash available. The normal test and PR check commands do not run this suite.
 */
import { doesNotMatch, equal, match, ok } from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { execa } from 'execa'

const ROOT = resolve(import.meta.dirname, '../..')
const SUITE = 'packages/util/deque/tests/deque.spec.ts'

function scratchDirectory(context: TestContext): string {
  const directory = mkdtempSync(join(tmpdir(), 'game-agent-codacy-'))
  context.after(() => rmSync(directory, { recursive: true, force: true }))
  return directory
}

async function runVitest(context: TestContext, enabled?: 'false' | 'true'): Promise<string> {
  const reportsDirectory = join(scratchDirectory(context), 'coverage')
  const env = { ...process.env }
  if (enabled === undefined) delete env.GAME_AGENT_COVERAGE
  else env.GAME_AGENT_COVERAGE = enabled
  await execa('pnpm', ['test', SUITE, '--coverage.reportsDirectory', reportsDirectory], {
    cwd: ROOT,
    env,
    extendEnv: false,
  })
  return join(reportsDirectory, 'lcov.info')
}

test('ordinary tests leave coverage disabled', async (context) => {
  equal(existsSync(await runVitest(context)), false)
})

test('the non-main coverage setting leaves coverage disabled', async (context) => {
  equal(existsSync(await runVitest(context, 'false')), false)
})

test('coverage includes repository-relative source records and omits test and generated code', async (context) => {
  const report = readFileSync(await runVitest(context, 'true'), 'utf8').replaceAll('\\', '/')
  const files = report.split(/\r?\n/).filter((line) => line.startsWith('SF:')).map((line) => line.slice(3))
  const deque = report.split('end_of_record').find((record) => record.includes('SF:packages/util/deque/src/index.ts'))
  ok(deque, 'expected the deque implementation in LCOV')
  match(deque, /^LH:[1-9]\d*$/m)
  ok(files.includes('apps/cli/src/main.ts'), 'expected CLI source even though the selected test does not load it')
  for (const file of files) {
    match(file, /^(?:packages\/[^/]+\/[^/]+|apps\/[^/]+)\/src\/.+\.tsx?$/)
    ok(!file.split('/').includes('..'), 'expected a path inside the repository: ' + file)
    doesNotMatch(file, /^packages\/test-support\/|\.d\.ts$/)
  }
  for (const file of [
    'packages/core/session/src/known-event-types.ts',
    'packages/session/session-format-catalog/src/generated.ts',
    'packages/workflow/workflow-ptc/src/guest-source.ts',
  ]) {
    ok(!files.includes(file), 'expected generated source to be excluded: ' + file)
  }
})

const OFFLINE_UPLOAD = [
  'curl() {',
  '  echo "download attempted"',
  '  while [[ $# -gt 0 && $1 != --output ]]; do shift; done',
  '  [[ $# -ge 2 ]] || return 2',
  '  printf "%s\\n" "#!/usr/bin/env bash" "echo reporter launched" > "$2"',
  '}',
  'export -f curl',
  'exec bash scripts/upload-codacy-coverage.sh',
].join('\n')

function runUpload(context: TestContext, projectToken: string) {
  return execa('bash', ['-c', OFFLINE_UPLOAD], {
    cwd: ROOT,
    env: {
      CODACY_PROJECT_TOKEN: projectToken,
      RUNNER_TEMP: scratchDirectory(context).replaceAll('\\', '/'),
      LC_ALL: 'C',
    },
    reject: false,
  })
}

test('a missing Codacy token stops the upload before download', async (context) => {
  const result = await runUpload(context, '')
  equal(result.exitCode, 1)
  match(result.stdout, /Set the CODACY_PROJECT_TOKEN repository secret/)
  doesNotMatch(result.stdout, /download attempted/)
})

test('a reporter with a mismatched checksum is never executed', async (context) => {
  const result = await runUpload(context, 'fixture')
  equal(result.exitCode, 1)
  match(result.stdout, /download attempted/)
  match(result.stdout, /codacy-coverage-reporter: FAILED/)
  doesNotMatch(result.stdout, /reporter launched/)
})
