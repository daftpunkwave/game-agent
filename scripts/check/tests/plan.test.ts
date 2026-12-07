/**
 * Responsibilities: Verify conservative affected-gate selection, platform classification and proof invalidation.
 * Contracts: Tests use scratch repositories and synthetic package graphs; no production files or remote APIs change.
 * Constraints: Assertions cover deletions, renamed packages, stale/failing proof and mandatory skipped test cases.
 */
import { deepEqual, equal, throws } from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, isAbsolute, join, relative } from 'node:path'
import { test } from 'node:test'
import { affectedPackages, packageRoot } from '../plan/impact.ts'
import { changedFiles } from '../plan/changes.ts'
import { createPlan, isDocumentation, planArguments, staticGates } from '../plan/plan.ts'
import { needsWindows, platformExclusion, requiresVmFlag, suiteLane } from '../source/suites.ts'
import { approvalConfigured } from '../ci/approval.ts'
import { reportProblems, suiteEnvironment } from '../source/run.ts'
import { mergedRunMatches, trustedRun, type MergedPullRequest, type WorkflowRun } from '../ci/github.ts'
import { combineReceipts, receiptMatches } from '../ci/receipt.ts'
import { reusable } from '../ci/reuse.ts'
import { mainReceiptMatches } from '../ci/intake.ts'
import { safeMember } from '../artifacts/archive.ts'
import type { VerificationReceipt } from '../plan/contracts.ts'
import { repositoryTool } from '../../repository-tools.ts'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'game-agent-plan-'))
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  git('init', '--quiet')
  git('config', 'user.email', 'fixture@example.invalid')
  git('config', 'user.name', 'Check Fixture')
  put('package.json', '{"private":true}')
  put('pnpm-lock.yaml', 'lockfileVersion: 9')
  put('README.md', '# Fixture\n')
  for (const [name, dependency] of [['algorithm', undefined], ['consumer', 'algorithm']] as const) {
    put(`packages/behavior/${name}/package.json`, JSON.stringify({ name: `@game-agent/${name}`, dependencies: dependency === undefined ? {} : { [`@game-agent/${dependency}`]: 'workspace:*' } }))
    put(`packages/behavior/${name}/src/index.ts`, 'export const value = 1\n')
    put(`packages/behavior/${name}/tests/value.spec.ts`, "import { test } from 'vitest'\ntest('value', () => {})\n")
  }
  git('add', '.')
  git('commit', '--quiet', '-m', 'test: establish fixture')
  return { root, put, git, base: git('rev-parse', 'HEAD') }
}

test('documentation allow list protects runtime Markdown fixtures', () => {
  equal(isDocumentation('docs/testing.md'), true)
  equal(isDocumentation('packages/behavior/algorithm/README.zh.md'), true)
  equal(isDocumentation('packages/behavior/algorithm/tests/instructions.md'), false)
  equal(isDocumentation('packages/behavior/algorithm/src/prompt.md'), false)
})

test('the base and current package graph preserve removed and renamed consumers', () => {
  const graph = [
    { name: 'a', dir: 'packages/core/old', dependencies: [] },
    { name: 'a', dir: 'packages/core/new', dependencies: [] },
    { name: 'b', dir: 'packages/core/b', dependencies: ['a'] },
    { name: 'c', dir: 'packages/core/c', dependencies: ['b'] },
  ]
  deepEqual(affectedPackages(['packages/core/old/src/index.ts'], graph), ['packages/core/b', 'packages/core/c', 'packages/core/old'])
})

test('package-group build helpers are global inputs, not phantom package roots', () => {
  equal(packageRoot('packages/client/tsdown.client.ts'), undefined)
  equal(packageRoot('packages/client/ui-chat/src/client/index.ts'), 'packages/client/ui-chat')
  const f = fixture()
  try {
    const plan = createPlan(f.root, { base: f.base, changed: ['packages/client/tsdown.client.ts'] })
    equal(plan.mode, 'full')
    equal(plan.source.length, 2)
    deepEqual(plan.platforms, ['linux', 'windows'])
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('gate families skip unrelated dependencies but keep document link validation', () => {
  const gates = staticGates(['packages/behavior/algorithm/src/index.ts'], false)
  equal(gates.headers, true)
  equal(gates.boundaries, true)
  equal(gates.notices, false)
  equal(gates.docs, true)
  equal(gates.tooling, false)
  equal(staticGates(['pnpm-lock.yaml'], false).notices, true)
})

test('full PR delta keeps earlier runtime changes after a documentation-only push', () => {
  const f = fixture()
  try {
    f.put('packages/behavior/algorithm/src/index.ts', 'export const value = 2\n')
    f.git('add', '.')
    f.git('commit', '--quiet', '-m', 'fix: change algorithm')
    const first = createPlan(f.root, { base: f.base })
    deepEqual(first.platforms, ['linux'])
    equal(first.source.length, 2)
    f.put('README.md', '# Changed documentation\n')
    const next = createPlan(f.root, { base: f.base })
    equal(next.fingerprints.runtime, first.fingerprints.runtime)
    equal(next.fingerprints.source, first.fingerprints.source)
    equal(next.platforms.length, 1)
    equal(next.changed.includes('packages/behavior/algorithm/src/index.ts'), true)
    f.put('packages/behavior/algorithm/tests/value.spec.ts', "import { test } from 'vitest'\ntest('updated', () => {})\n")
    const changed = createPlan(f.root, { base: f.base })
    equal(changed.fingerprints.verification.linux === first.fingerprints.verification.linux, false)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('a pure documentation PR needs no runtime certification', () => {
  const f = fixture()
  try {
    f.put('README.md', '# Updated\n')
    const plan = createPlan(f.root, { base: f.base })
    deepEqual(plan.platforms, [])
    deepEqual(plan.source, [])
    equal(plan.smoke, false)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('deleted paths and untracked fixture inputs remain part of the delta', () => {
  const f = fixture()
  try {
    rmSync(join(f.root, 'packages/behavior/algorithm/src/index.ts'))
    f.put('packages/behavior/algorithm/tests/new.json', '{}')
    const changed = changedFiles(f.root, f.base)
    equal(changed.includes('packages/behavior/algorithm/src/index.ts'), true)
    equal(changed.includes('packages/behavior/algorithm/tests/new.json'), true)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('E2E lanes are exhaustive and platform exclusions are explicit', () => {
  equal(suiteLane('packages/ptc-runtime/ptc-runtime-node/tests/built-lib.e2e.ts'), 'artifacts')
  equal(suiteLane('packages/core/agent-loop/tests/request-cache.e2e.ts'), 'external')
  equal(suiteLane('packages/session/session-checkpoint-policy/tests/crash-recovery.e2e.ts'), 'integration')
  equal(suiteLane('packages/client/attach/tests/units.client.spec.ts'), 'integration')
  equal(suiteLane('packages/client/ui-chat/tests/chat.client.spec.tsx'), 'integration')
  equal(suiteLane('packages/test-support/client-runtime/tests/assembly-test-client.client.spec.ts'), 'integration')
  equal(suiteLane('packages/api/job-controller/tests/client-apply.client.spec.ts'), 'integration')
  equal(suiteLane('packages/client/attach/tests/attach.client.spec.ts'), 'artifacts')
  equal(suiteLane('packages/session/session-persistence-jsonl/tests/lease.two-process.e2e.ts'), 'artifacts')
  equal(suiteLane('packages/session/session-persistence-sqlite/tests/legacy-open.two-process.e2e.ts'), 'artifacts')
  equal(requiresVmFlag('packages/ptc-runtime/ptc-runtime-node/tests/imports-process.spec.ts'), false)
  equal(requiresVmFlag('packages/ptc-runtime/ptc-runtime-node/tests/imports.spec.ts'), true)
  equal(suiteLane('packages/deliverables/workspace-changes/tests/plugin.spec.ts'), 'integration')
  throws(() => suiteLane('packages/core/unknown/tests/unknown.e2e.ts'), /classify/)
  equal(platformExclusion('packages/session/session-checkpoint-policy/tests/crash-recovery.e2e.ts', 'windows') !== undefined, true)
})

test('platform selection follows concrete I/O consumers without treating every composition root as Windows-dependent', () => {
  equal(needsWindows(['packages/behavior/behavior-tree', 'packages/boot/app', 'apps/cli']), false)
  equal(needsWindows(['packages/behavior/behavior-tree', 'packages/fs/fs-local']), true)
  equal(needsWindows(['packages/util/deque']), false)
  equal(needsWindows(['packages/kernel/loader']), true)
})

test('unprotected or missing approval reviewers cannot authorize heavy execution', () => {
  equal(approvalConfigured({}), false)
  equal(approvalConfigured({ protection_rules: [{ type: 'required_reviewers', reviewers: [] }] }), false)
  equal(approvalConfigured({ protection_rules: [{ type: 'required_reviewers', reviewers: [{}] }] }), false)
  equal(approvalConfigured({ protection_rules: [{ type: 'required_reviewers', reviewers: [{ type: 'User', reviewer: { id: 1 } }] }] }), true)
})

test('full coverage does not put generated-binding tests into the pre-build Windows lane', () => {
  const f = fixture()
  try {
    f.put('packages/client/attach/package.json', '{"name":"@game-agent/client-attach"}')
    f.put('packages/client/attach/tests/units.client.spec.ts', 'export {}\n')
    const plan = createPlan(f.root, { base: f.base, coverage: true })
    equal(plan.mode, 'full')
    equal(plan.source.includes('packages/client/attach/tests/units.client.spec.ts'), false)
    equal(plan.integration.linux.includes('packages/client/attach/tests/units.client.spec.ts'), false)
    equal(plan.integration.windows.includes('packages/client/attach/tests/units.client.spec.ts'), true)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('TSX component suites are discovered and retain the generated-binding integration prerequisite', () => {
  const f = fixture()
  try {
    f.put('packages/client/ui-chat/package.json', '{"name":"@game-agent/client-ui-chat"}')
    f.put('packages/client/ui-chat/tests/chat.client.spec.tsx', 'export {}\n')
    const plan = createPlan(f.root, { base: f.base, full: true })
    equal(plan.integration.linux.includes('packages/client/ui-chat/tests/chat.client.spec.tsx'), true)
    equal(plan.source.includes('packages/client/ui-chat/tests/chat.client.spec.tsx'), false)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('unknown CLI flags do not silently change verification scope', () => {
  throws(() => planArguments(['--base']), /requires a value/)
  throws(() => planArguments(['--fast']), /Unknown/)
  equal(planArguments(['--coverage']).full, true)
})

test('cancelled, failed and manual workflow runs are not PR proof', () => {
  const run: WorkflowRun = { id: 1, run_attempt: 1, head_sha: 'abc', head_branch: 'feature', event: 'pull_request', conclusion: 'success', path: '.github/workflows/check.yml', pull_requests: [{ number: 1 }] }
  const jobs = ['check (ubuntu-latest)', 'certification', 'verify (linux)'].map((name) => ({ name, conclusion: 'success' }))
  equal(trustedRun(run, jobs, ['linux']), true)
  equal(trustedRun({ ...run, conclusion: 'cancelled' }, jobs, ['linux']), false)
  equal(trustedRun({ ...run, event: 'workflow_dispatch' }, jobs, ['linux']), false)
  equal(trustedRun(run, jobs.slice(0, 2), ['linux']), false)
})

test('merged PR proof survives omitted workflow associations but binds repository, head and squash commit', () => {
  const repository = 'owner/repository'
  const commit = 'd'.repeat(40)
  const run: WorkflowRun = { id: 1, run_attempt: 1, head_sha: 'a'.repeat(40), head_branch: 'fix/example', event: 'pull_request', conclusion: 'success', path: '.github/workflows/check.yml', pull_requests: [] }
  const pull: MergedPullRequest = { number: 119, merged_at: '2026-12-03T00:56:00Z', merge_commit_sha: commit,
    head: { sha: run.head_sha, ref: run.head_branch }, base: { ref: 'main', repo: { full_name: repository } } }
  equal(mergedRunMatches(repository, run, pull, 119, commit), true)
  equal(mergedRunMatches(repository, { ...run, event: 'workflow_dispatch' }, pull, 119, commit), false)
  equal(mergedRunMatches(repository, { ...run, head_sha: 'b'.repeat(40) }, pull, 119, commit), false)
  equal(mergedRunMatches(repository, { ...run, head_branch: 'another' }, pull, 119, commit), false)
  equal(mergedRunMatches(repository, run, { ...pull, merged_at: null }, 119, commit), false)
  equal(mergedRunMatches(repository, run, { ...pull, merge_commit_sha: 'c'.repeat(40) }, 119, commit), false)
  equal(mergedRunMatches(repository, run, { ...pull, number: 120 }, 119, commit), false)
  equal(mergedRunMatches(repository, run, { ...pull, base: { ...pull.base, ref: 'release' } }, 119, commit), false)
  equal(mergedRunMatches(repository, run, { ...pull, base: { ...pull.base, repo: { full_name: 'other/repository' } } }, 119, commit), false)
  equal(mergedRunMatches(repository, { ...run, head_sha: 'b'.repeat(40), pull_requests: [{ number: 119 }] }, pull, 119, commit), false)
})

test('receipt invalidation and main tree parity are enforced', () => {
  const f = fixture()
  try {
    f.put('packages/behavior/algorithm/src/index.ts', 'export const value = 2\n')
    const plan = createPlan(f.root, { base: f.base })
    const proof: VerificationReceipt = { version: 1, platform: 'linux', fingerprint: plan.fingerprints.verification.linux, runtime: plan.fingerprints.runtime,
      policy: plan.fingerprints.policy, commit: plan.commit, tree: plan.tree, runId: '1', attempt: '1', node: 'v24.22.3',
      integration: plan.integration.linux, artifacts: plan.artifacts.linux, outputDigest: 'a'.repeat(64), coverageDigest: null }
    equal(receiptMatches(plan, proof, 'linux'), true)
    equal(receiptMatches(plan, { ...proof, fingerprint: 'stale' }, 'linux'), false)
    throws(() => combineReceipts(plan, [], '1', '1'), /Missing/)
    const combined = combineReceipts(plan, [proof], '1', '1')
    throws(() => combineReceipts(plan, [proof], '1', '2'), /Mixed attempts/)
    throws(() => combineReceipts(plan, [{ ...proof, runId: '2' }], '1', '1'), /foreign run/)
    equal(reusable(plan, plan, combined), true)
    equal(mainReceiptMatches({ ...plan, tree: 'different' }, plan, combined), false)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('source children inherit only the source condition, while artifact children cannot resolve source exports', () => {
  const ambient = { NODE_OPTIONS: '--require preload.cjs', MODEL_API_KEY: 'fixture-secret', MODEL_BASE_URL: 'https://example.invalid' }
  const source = suiteEnvironment('source', false, ambient)
  equal(source.NODE_OPTIONS, '--conditions=@game-agent/source')
  equal(source.MODEL_API_KEY, undefined)
  equal(source.MODEL_BASE_URL, undefined)
  const integration = suiteEnvironment('integration', false, ambient)
  equal(integration.NODE_OPTIONS, undefined)
  const artifacts = suiteEnvironment('artifacts', false, ambient)
  equal(artifacts.NODE_OPTIONS, undefined)
  equal(artifacts.MODEL_API_KEY, undefined)
  equal(ambient.NODE_OPTIONS, '--require preload.cjs')
})

test('an unbuilt source subprocess loads the source branch, but an artifact subprocess fails on absent output', () => {
  const f = fixture()
  try {
    f.put('node_modules/@fixture/entry/package.json', JSON.stringify({ type: 'module', exports: { '@game-agent/source': './source.js', default: './absent.js' } }))
    f.put('node_modules/@fixture/entry/source.js', 'export const value = 42\n')
    const args = ['--input-type=module', '--eval', 'const entry = await import("@fixture/entry"); process.stdout.write(String(entry.value))']
    const source = spawnSync(process.execPath, args, { cwd: f.root, env: suiteEnvironment('source', false), encoding: 'utf8' })
    equal(source.status, 0, source.stderr)
    equal(source.stdout, '42')
    f.put('worker.mjs', 'import { parentPort } from "node:worker_threads"; import { value } from "@fixture/entry"; parentPort.postMessage(value)')
    const workerProgram = `import { Worker } from "node:worker_threads"; const worker = new Worker(${JSON.stringify(join(f.root, 'worker.mjs'))}, { execArgv: [] }); const value = await new Promise((resolve, reject) => { worker.once("message", resolve); worker.once("error", reject) }); process.stdout.write(String(value))`
    const worker = spawnSync(process.execPath, ['--input-type=module', '--eval', workerProgram], { cwd: f.root, env: suiteEnvironment('source', false), encoding: 'utf8', timeout: 5_000 })
    equal(worker.status, 0, worker.stderr)
    equal(worker.stdout, '42')
    const artifacts = spawnSync(process.execPath, args, { cwd: f.root, env: suiteEnvironment('artifacts', false), encoding: 'utf8' })
    equal(artifacts.status, 1)
    equal(artifacts.stderr.includes('ERR_MODULE_NOT_FOUND'), true)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('mandatory empty or skipped integration results fail rather than become green', () => {
  equal(reportProblems({ numTotalTests: 0 }, ['packages/core/a/tests/a.e2e.ts'], true).length, 2)
  const file = 'packages/core/a/tests/a.e2e.ts'
  equal(reportProblems({ numTotalTests: 1, testResults: [{ name: file, assertionResults: [{ status: 'pending', fullName: 'required' }] }] }, [file], true).length, 1)
})

test('compiled archives cannot extract links or traversal targets by path', () => {
  equal(safeMember('packages/core/a/lib/index.js'), true)
  equal(safeMember('apps/cli/lib/'), true)
  equal(safeMember('apps/web/dist/index.html'), true)
  equal(safeMember('apps/web/src/main.ts'), false)
  equal(safeMember('packages/core/a/lib/../../src/index.ts'), false)
  equal(safeMember('/etc/passwd'), false)
  equal(safeMember('node_modules/unsafe.js'), false)
  equal(safeMember('apps/web/dist/node_modules/unsafe.js'), false)
  equal(safeMember('packages/core/a/lib/node_modules/unsafe.js'), false)
})

function toolCandidate(directory: string, tool: 'git' | 'tar' | 'gh' = 'git'): string {
  mkdirSync(directory, { recursive: true })
  const file = join(directory, process.platform === 'win32' ? `${tool}.exe` : tool)
  writeFileSync(file, "#!/bin/sh\nprintf 'workspace-shadow\\n'\n")
  chmodSync(file, 0o755)
  return file
}

function toolFixture() {
  const scratch = mkdtempSync(join(tmpdir(), 'game-agent-tool-path-'))
  const root = join(scratch, 'checkout')
  mkdirSync(join(root, '.git'), { recursive: true })
  return { scratch, root, installed: join(scratch, 'checkout-installed') }
}

const toolModule = new URL('../../repository-tools.ts', import.meta.url).href

test('repository tools ignore cwd, relative entries, nested projects and dependency directories', () => {
  const f = toolFixture()
  try {
    const nested = join(f.root, 'packages/core/a/bin')
    const dependency = join(f.scratch, 'dependencies/node_modules/.bin')
    const projectDependency = join(f.root, 'node_modules/.bin')
    const otherCheckout = join(f.scratch, 'other-checkout')
    mkdirSync(join(otherCheckout, '.git'), { recursive: true })
    for (const tool of ['git', 'tar', 'gh'] as const) {
      for (const directory of [f.root, join(f.root, 'bin'), nested, dependency, projectDependency, otherCheckout, f.installed]) toolCandidate(directory, tool)
    }
    const excluded = ['', '.', 'bin', relative(f.root, f.installed), f.root, nested, projectDependency, dependency, otherCheckout]
    if (process.platform === 'win32') excluded.push('C:bin', '\\bin', '/bin')
    const searchPath = [...excluded, f.installed].join(delimiter)
    const program = `import { repositoryTool } from ${JSON.stringify(toolModule)}; process.stdout.write(JSON.stringify(['git', 'tar', 'gh'].map(tool => repositoryTool(tool, ${JSON.stringify(f.root)}, ${JSON.stringify(searchPath)}))))`
    const result = spawnSync(process.execPath, ['--input-type=module', '--eval', program], { cwd: f.root, env: { ...process.env, PATH: searchPath }, encoding: 'utf8', timeout: 5_000 })
    equal(result.status, 0, result.stderr)
    const selected = JSON.parse(result.stdout) as string[]
    deepEqual(selected, ['git', 'tar', 'gh'].map((tool) => realpathSync(join(f.installed, process.platform === 'win32' ? `${tool}.exe` : tool))))
    equal(selected.every(isAbsolute), true)
    throws(() => repositoryTool('git', f.root, excluded.join(delimiter)), /No installed git executable/)
    mkdirSync(join(f.installed, 'node_modules'))
    throws(() => repositoryTool('git', f.root, `${join(f.installed, 'node_modules')}/..`), /No installed git executable/)
  } finally { rmSync(f.scratch, { recursive: true, force: true }) }
})

test('repository tools reject absent candidates and non-file candidates without implicit fallback', () => {
  const f = toolFixture()
  try {
    mkdirSync(join(f.installed, process.platform === 'win32' ? 'git.exe' : 'git'), { recursive: true })
    throws(() => repositoryTool('git', f.root, f.installed), /No installed git executable/)
    throws(() => repositoryTool('git', f.root, join(f.scratch, 'missing')), /No installed git executable/)
    throws(() => repositoryTool('git', f.root, ''), /No installed git executable/)
  } finally { rmSync(f.scratch, { recursive: true, force: true }) }
})

test('repository tools reject non-executable POSIX candidates', { skip: process.platform === 'win32' ? 'Windows does not enforce POSIX executable mode bits' : false }, () => {
  const f = toolFixture()
  try {
    const candidate = toolCandidate(f.installed)
    chmodSync(candidate, 0o644)
    throws(() => repositoryTool('git', f.root, f.installed), /No installed git executable/)
  } finally { rmSync(f.scratch, { recursive: true, force: true }) }
})

test('repository tools reject project and dependency directory aliases and canonicalize installed aliases', (context) => {
  const f = toolFixture()
  const aliases: string[] = []
  try {
    const project = dirname(toolCandidate(join(f.root, 'packages/core/a/bin')))
    const dependency = dirname(toolCandidate(join(f.scratch, 'dependencies/node_modules/tool-bin')))
    const installed = toolCandidate(f.installed)
    const projectAlias = join(f.scratch, 'project-alias')
    const dependencyAlias = join(f.scratch, 'dependency-alias')
    const installedAlias = join(f.scratch, 'installed-alias')
    const projectInstalledAlias = join(f.root, 'installed-alias')
    const dependencyInstalledAlias = join(f.scratch, 'dependencies/node_modules/installed-alias')
    try {
      const type = process.platform === 'win32' ? 'junction' : 'dir'
      for (const [target, alias] of [
        [project, projectAlias],
        [dependency, dependencyAlias],
        [f.installed, installedAlias],
        [f.installed, projectInstalledAlias],
        [f.installed, dependencyInstalledAlias],
      ] as const) {
        symlinkSync(target, alias, type)
        aliases.push(alias)
      }
    } catch (error) {
      if (!['EPERM', 'EACCES', 'ENOSYS', 'ENOTSUP'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
      context.skip(`Directory symlinks are unavailable: ${(error as NodeJS.ErrnoException).code}`)
      return
    }
    equal(repositoryTool('git', f.root, [projectAlias, dependencyAlias, installedAlias].join(delimiter)), realpathSync(installed))
    throws(() => repositoryTool('git', f.root, [projectAlias, dependencyAlias].join(delimiter)), /No installed git executable/)
    throws(() => repositoryTool('git', f.root, [projectInstalledAlias, dependencyInstalledAlias].join(delimiter)), /No installed git executable/)
    throws(() => repositoryTool('git', project, project), /No installed git executable/)
  } finally {
    for (const alias of aliases) unlinkSync(alias)
    rmSync(f.scratch, { recursive: true, force: true })
  }
})

test('repository tools reject project and dependency executable symlinks and select a canonical installed target', (context) => {
  const f = toolFixture()
  try {
    const project = toolCandidate(join(f.root, 'packages/core/a/bin'))
    const dependency = toolCandidate(join(f.scratch, 'dependencies/node_modules/tool-bin'))
    const installed = toolCandidate(f.installed)
    const aliases = ['project-link', 'dependency-link', 'installed-link'].map((name) => join(f.scratch, name))
    for (const directory of aliases) mkdirSync(directory)
    try {
      for (const [index, target] of [project, dependency, installed].entries()) {
        symlinkSync(target, join(aliases[index]!, process.platform === 'win32' ? 'git.exe' : 'git'), 'file')
      }
    } catch (error) {
      if (!['EPERM', 'EACCES', 'ENOSYS', 'ENOTSUP'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
      context.skip(`Executable symlinks are unavailable: ${(error as NodeJS.ErrnoException).code}`)
      return
    }
    equal(repositoryTool('git', f.root, aliases.join(delimiter)), realpathSync(installed))
    throws(() => repositoryTool('git', f.root, aliases.slice(0, 2).join(delimiter)), /No installed git executable/)
  } finally { rmSync(f.scratch, { recursive: true, force: true }) }
})

test('Git delta, base graph and documentation subprocesses bypass workspace tools and retain read-only argument arrays', () => {
  const installedGit = repositoryTool('git')
  const f = fixture()
  try {
    toolCandidate(f.root)
    const dependency = dirname(toolCandidate(join(f.root, 'node_modules/.bin')))
    const searchPath = [f.root, '.', dependency, dirname(installedGit)].join(delimiter)
    const changesModule = new URL('../plan/changes.ts', import.meta.url).href
    const impactModule = new URL('../plan/impact.ts', import.meta.url).href
    const documentationModule = new URL('../../doc-corpus.ts', import.meta.url).href
    const program = `import { git, changedFiles } from ${JSON.stringify(changesModule)}; import { basePackageGraph } from ${JSON.stringify(impactModule)}; import { discoverDocumentationFiles } from ${JSON.stringify(documentationModule)}; const args = Object.freeze(['--version']); process.stdout.write(JSON.stringify({ version: git(${JSON.stringify(f.root)}, args).trim(), args, graph: basePackageGraph(${JSON.stringify(f.root)}, ${JSON.stringify(f.base)}), changed: changedFiles(${JSON.stringify(f.root)}, ${JSON.stringify(f.base)}), docs: discoverDocumentationFiles(${JSON.stringify(f.root)}) }))`
    const result = spawnSync(process.execPath, ['--input-type=module', '--eval', program], { cwd: f.root, env: { ...process.env, PATH: searchPath }, encoding: 'utf8', timeout: 10_000 })
    equal(result.status, 0, result.stderr)
    const output = JSON.parse(result.stdout) as { version: string; args: string[]; graph: { name: string }[]; changed: string[]; docs: { allMarkdown: string[] } }
    equal(output.version.startsWith('git version '), true)
    deepEqual(output.args, ['--version'])
    deepEqual(output.graph.map((node) => node.name), ['@game-agent/algorithm', '@game-agent/consumer'])
    equal(output.changed.includes(process.platform === 'win32' ? 'git.exe' : 'git'), true)
    deepEqual(output.docs.allMarkdown, ['README.md'])
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('archive subprocesses bypass archive-cwd and workspace tools while retaining confined round-trip output', () => {
  const installedGit = repositoryTool('git')
  const installedTar = repositoryTool('tar')
  const f = fixture()
  const archives = mkdtempSync(join(tmpdir(), 'game-agent-archive-path-'))
  try {
    toolCandidate(archives, 'tar')
    toolCandidate(f.root, 'tar')
    toolCandidate(f.root, 'git')
    const dependency = dirname(toolCandidate(join(f.root, 'node_modules/.bin'), 'tar'))
    toolCandidate(dependency, 'git')
    f.put('packages/behavior/algorithm/lib/index.js', 'export const value = 42\n')
    const searchPath = [f.root, dependency, dirname(installedTar), dirname(installedGit)].join(delimiter)
    const archiveModule = new URL('../artifacts/archive.ts', import.meta.url).href
    const changesModule = new URL('../plan/changes.ts', import.meta.url).href
    const archive = join(archives, 'outputs.tar.gz')
    const output = join(f.root, 'packages/behavior/algorithm/lib')
    const program = `import { packOutputs, restoreOutputs } from ${JSON.stringify(archiveModule)}; import { fileDigest } from ${JSON.stringify(changesModule)}; import { readFileSync, rmSync } from 'node:fs'; packOutputs(${JSON.stringify(f.root)}, ${JSON.stringify(archive)}); const digest = fileDigest(${JSON.stringify(archive)}); rmSync(${JSON.stringify(output)}, { recursive: true }); restoreOutputs(${JSON.stringify(f.root)}, ${JSON.stringify(archive)}, digest); process.stdout.write(readFileSync(${JSON.stringify(join(output, 'index.js'))}, 'utf8'))`
    const result = spawnSync(process.execPath, ['--input-type=module', '--eval', program], { cwd: f.root, env: { ...process.env, PATH: searchPath }, encoding: 'utf8', timeout: 10_000 })
    equal(result.status, 0, result.stderr)
    equal(result.stdout, 'export const value = 42\n')
  } finally {
    rmSync(f.root, { recursive: true, force: true })
    rmSync(archives, { recursive: true, force: true })
  }
})
