/**
 * Responsibilities: Classify source, built-artifact, and environment-dependent suites independently of scheduling.
 * Contracts: Every E2E suite has an explicit owner lane; unknown E2E files fail closed until classified.
 * Constraints: Default CI never loads model credentials or silently treats a missing sandbox backend as coverage.
 */
import type { Platform } from '../plan/contracts.ts'

/** Keyless source integration suites; their subprocesses may resolve TypeScript, not compiled artifacts. */
export const SOURCE_INTEGRATION = [
  'packages/context/time-context/tests/time-context.e2e.ts',
  'packages/goal/goal/tests/goal.e2e.ts',
  'packages/session-query/session-query-sqlite/tests/load-path.e2e.ts',
  'packages/session/session-checkpoint-policy/tests/crash-recovery.e2e.ts',
  'packages/session/session-persistence-jsonl/tests/teardown-loader.e2e.ts',
  'packages/session/session-projection/tests/loader-compatibility.e2e.ts',
  'packages/session/session-telemetry-otel/tests/loader-composition.e2e.ts',
  'packages/experimental/auto-review/tests/auto-review.e2e.ts',
  'packages/experimental/timeline/tests/persistence-process.e2e.ts',
  'packages/mcp/mcp-client/tests/mcp-client.e2e.ts',
] as const

/** Tests exercise plain-Node children through compiled package exports, while the assertions run in a TypeScript test process. */
export const ARTIFACT_SUITES = [
  'apps/web/tests/document-preview.e2e.ts',
  'packages/client/attach/tests/attach.client.spec.ts',
  'packages/session/session-persistence-jsonl/tests/lease.two-process.e2e.ts',
  'packages/session/session-persistence-sqlite/tests/legacy-open.two-process.e2e.ts',
  'packages/api/job-controller/tests/built-lib.e2e.ts',
  'packages/api/remotes/tests/built-lib.e2e.ts',
  'packages/core/tool-executor-ptc/tests/exports.built.e2e.ts',
  'packages/core/tools/tests/exports.built.e2e.ts',
  'packages/deliverables/tool-present/tests/built-errors.e2e.ts',
  'packages/ptc-runtime/ptc-runtime-node/tests/built-lib.e2e.ts',
  'packages/ptc-runtime/ptc-runtime-node/tests/persistent-built.e2e.ts',
  'packages/sdk/server/tests/built-scope-carrier.e2e.ts',
  'packages/session/session-persistence-jsonl/tests/built-migration-worker.e2e.ts',
  'packages/subprocess/subprocess-local/tests/spawn-runner-built.e2e.ts',
  'packages/workflow/workflow-ptc/tests/built-runtime.e2e.ts',
] as const

/** Explicitly optional certification inputs, never part of ordinary source or artifact runs. */
export const EXTERNAL_SUITES: Readonly<Record<string, string>> = {
  'packages/context/agent-instructions/tests/agent-instructions.e2e.ts': 'Requires a real model credential',
  'packages/core/agent-loop/tests/request-cache.e2e.ts': 'Requires a real model credential',
  'packages/fs/tool-fs/tests/fs-tools.e2e.ts': 'Requires a real model credential',
  'packages/subagent/subagent-spawn-in-process/tests/spawn-in-process.e2e.ts': 'Requires a real model credential',
  'packages/workflow/workflow-ptc/tests/workflow-ptc.e2e.ts': 'Requires a real model credential',
  'packages/ptc-runtime/ptc-runtime-node/tests/embedded-carrier.e2e.ts': 'Requires an externally packaged runtime',
  'packages/sandbox/sandbox-local/tests/packed-install.e2e.ts': 'Requires native release packages not shipped in this repository',
  'packages/sandbox/sandbox-local/tests/bwrap.e2e.ts': 'Requires a real Linux bubblewrap backend',
  'packages/sandbox/sandbox-local/tests/landlock.e2e.ts': 'Requires a real Linux Landlock backend',
  'packages/shell/bash-sandbox/tests/bwrap.e2e.ts': 'Requires a real Linux bubblewrap backend',
  'packages/shell/bash-sandbox/tests/landlock.e2e.ts': 'Requires a real Linux Landlock backend',
  'packages/shell/pwsh-sandbox/tests/acl.e2e.ts': 'Requires PowerShell 7 as a non-administrator on Windows',
}

export const PROCESS_BOUND = [
  'packages/session/session-persistence-jsonl/tests/jsonl.spec.ts',
  'packages/subprocess/subprocess-local/tests/process-exit.spec.ts',
  'packages/subprocess/subprocess-local/tests/spawn.spec.ts',
  'packages/context/time-context/tests/time-context.spec.ts',
  'packages/boot/app-boot/tests/app-boot.spec.ts',
  'packages/workflow/workflow-ptc/tests/workflow-ptc.spec.ts',
  'packages/ptc-runtime/ptc-runtime-node/tests/imports.spec.ts',
]

const WINDOWS_EXCLUDED = [
  /^packages\/subprocess\/subprocess\/tests\//,
  /^packages\/subprocess\/subprocess-local\/tests\/(local|process-inspector|spawn|terminal)\.spec\.ts$/,
  /^packages\/(shell\/(bash-local|bash-sandbox|tool-bash)|terminal\/terminal-bash|sandbox\/sandbox-local)\/tests\//,
  /^packages\/boot\/app-boot\/tests\/linked-resolution-matrix\.spec\.ts$/,
  /^packages\/session\/session-checkpoint-policy\/tests\/crash-recovery\.e2e\.ts$/,
]
const STANDARD_USER_ACL = /^packages\/sandbox\/sandbox-windows-acl\/tests\/(diagnose-script|runner)\.spec\.ts$/
const WINDOWS_ONLY = /^packages\/(subprocess\/win32-process|sandbox\/sandbox-windows-acl)\/tests\//
const HOSTED_WINDOWS_ONLY = 'packages/shell/tool-pwsh-persistent/tests/loader-composition.spec.ts'

/** Only suites whose own worker constructs VM modules receive the experimental VM flag. */
export function requiresVmFlag(file: string): boolean {
  return PROCESS_BOUND.includes(file) || file.endsWith('.e2e.ts')
}

/** Process-backed and compiler-matrix suites belong to the authorized source integration lane. */
export function isHeavySource(file: string): boolean {
  return PROCESS_BOUND.includes(file)
    || /\.client\.(test|spec)\.tsx?$/.test(file)
    || /^packages\/(typert\/generator|ptc-runtime\/ptc-runtime-node|subprocess\/subprocess-local|boot\/(app-boot|hmr)|client\/|test-support\/client-runtime|deliverables\/workspace-changes|shell\/|terminal\/)/.test(file)
    || file === 'packages/boot/app-boot/tests/linked-resolution-matrix.spec.ts'
}

/** Why a suite is not executable on this runner; an omitted suite is visible in the plan. */
export function platformExclusion(file: string, platform: Platform, hosted = true): string | undefined {
  if (platform === 'windows' && WINDOWS_EXCLUDED.some((pattern) => pattern.test(file))) return 'POSIX-only suite or Linux resolution matrix'
  if (hosted && STANDARD_USER_ACL.test(file)) return 'Requires a standard-user Windows runner; hosted Windows runs elevated'
  if (platform === 'linux' && WINDOWS_ONLY.test(file)) return 'Windows-specific API suite'
  if (platform === 'linux' && hosted && file === HOSTED_WINDOWS_ONLY) return 'Real PowerShell composition is covered on Windows'
  return undefined
}

/** Return an exhaustive E2E classification, refusing unregistered prerequisites. */
export function suiteLane(file: string): 'source' | 'integration' | 'artifacts' | 'external' {
  if ((ARTIFACT_SUITES as readonly string[]).includes(file)) return 'artifacts'
  if (/\.(test|spec)\.tsx?$/.test(file)) return isHeavySource(file) ? 'integration' : 'source'
  if ((SOURCE_INTEGRATION as readonly string[]).includes(file)) return 'integration'
  if (Object.hasOwn(EXTERNAL_SUITES, file)) return 'external'
  throw new Error(`${file}: classify the E2E prerequisite in scripts/check/source/suites.ts`)
}

/** Groups backed by OS I/O need both supported runner families when their behavior changes. */
export function needsWindows(packages: readonly string[]): boolean {
  const pureUtilities = /^packages\/util\/(brand|chunked-list|code-language|deque|error|time|timeout|values)$/
  // A composition root alone does not make deterministic protocol/BT code OS-dependent; concrete I/O consumers do.
  return packages.some((dir) => !pureUtilities.test(dir) && /^(packages\/(fs|shell|subprocess|sandbox|terminal|storage|session|session-query|ptc-runtime|sdk|api|client|mcp|util)\/|packages\/boot\/(app-boot|cmdline|config-editor|hmr)$|packages\/kernel\/(loader|include|hmr|logger-console)$)/.test(dir))
}
