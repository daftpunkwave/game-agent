/**
 * Responsibilities: Select applicable gates and verification suites from the complete PR delta.
 * Contracts: Unknown global inputs expand to full verification; documentation cannot erase a prior runtime obligation.
 * Constraints: Scheduling is conservative at package boundaries. Reuse requires exact input fingerprints and CI provenance.
 */
import { writeFileSync, appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { affectedPackages, basePackageGraph, packageRoot, readPackageGraph } from './impact.ts'
import { changedFiles, commitOf, compareCodeUnits, hashFiles, projectFiles, treeOf } from './changes.ts'
import { EXTERNAL_SUITES, needsWindows, platformExclusion, suiteLane } from '../source/suites.ts'
import type { CheckPlan, Platform, StaticGates } from './contracts.ts'

const PACKAGE_DOCUMENT = /^(packages(\/[^/]+){0,2}|apps(\/[^/]+)?|examples(\/[^/]+)?)\/(README|AGENTS)(\.[a-z-]+)?\.(md|i18n\.yaml)$/

/** An allow list, not a broad extension filter inside runtime and fixture directories. */
export function isDocumentation(file: string): boolean {
  if (/^(docs\/|\.agents\/|\.github\/(ISSUE_TEMPLATE|PULL_REQUEST_TEMPLATE)\/)/.test(file)) return true
  if (/^(packages|apps|examples)\//.test(file)) return PACKAGE_DOCUMENT.test(file)
  return file === 'LICENSE' || /\.(md|i18n\.yaml)$/.test(file)
}

/** Gate selection preserves global invariants while avoiding unrelated gate families. */
export function staticGates(changed: readonly string[], full: boolean): StaticGates {
  const typed = changed.some((file) => /\.[cm]?tsx?$/.test(file))
  const manifests = changed.some((file) => /(^|\/)package\.json$|^pnpm-(lock|workspace)\.yaml$/.test(file))
  const scripts = changed.some((file) => file.startsWith('scripts/') || file.startsWith('vitest') || file.startsWith('.github/workflows/'))
  return {
    headers: full || typed,
    boundaries: full || typed || manifests || scripts,
    projects: full || typed || manifests || scripts || changed.some((file) => /(^|\/)tsconfig[^/]*\.json$/.test(file)),
    notices: full || manifests || changed.includes('THIRD_PARTY_NOTICES.md') || changed.includes('.github/dependency-review-config.yml'),
    // File deletion, package classification and headings can invalidate links in documents that did not change.
    docs: full || changed.length > 0,
    tooling: full || scripts,
  }
}

/** Construct a deterministic plan, also used by regression tests with supplied graphs and file inventories. */
export function createPlan(root: string, options: { base: string; full?: boolean; coverage?: boolean; changed?: readonly string[] }): CheckPlan {
  const files = projectFiles(root)
  const changed = options.changed ?? changedFiles(root, options.base)
  const executableChanges = changed.filter((file) => !isDocumentation(file))
  const global = executableChanges.filter((file) => packageRoot(file) === undefined)
  const full = options.full === true || options.coverage === true || global.length > 0
  const graphs = [...basePackageGraph(root, options.base), ...readPackageGraph(root, files)]
  const runtimeChanges = executableChanges.filter((file) => !/\/tests\/.*\.(test|spec|e2e)\.ts$/.test(file))
  const packages = [...new Set([
    ...affectedPackages(runtimeChanges, graphs, full),
    ...executableChanges.filter((file) => file.includes('/tests/')).map(packageRoot).filter((dir): dir is string => dir !== undefined),
  ])].sort(compareCodeUnits)
  const tests = files.filter((file) => /\/(tests)\/.*\.(test|spec|e2e)\.ts$/.test(file) && /^(packages|apps)\//.test(file))
  for (const file of tests) suiteLane(file)
  const selected = tests.filter((file) => packages.includes(packageRoot(file) ?? ''))
  const source = selected.filter((file) => options.coverage === true ? /\.(test|spec)\.ts$/.test(file) : suiteLane(file) === 'source')
  const platforms: Platform[] = packages.length === 0 ? [] : full || needsWindows(packages) ? ['linux', 'windows'] : ['linux']
  const integration: Record<Platform, string[]> = { linux: [], windows: [] }
  const artifacts: Record<Platform, string[]> = { linux: [], windows: [] }
  const omitted = selected.flatMap((file) => {
    const lane = suiteLane(file)
    if (lane === 'external') return [{ file, reason: EXTERNAL_SUITES[file] ?? 'External prerequisite' }]
    return platforms.flatMap((platform) => {
      const reason = platformExclusion(file, platform)
      if (reason !== undefined) return [{ file, reason: `${platform}: ${reason}` }]
      if (lane === 'integration' && !(options.coverage === true && /\.(test|spec)\.ts$/.test(file))) integration[platform].push(file)
      if (lane === 'artifacts') artifacts[platform].push(file)
      return []
    })
  })
  const policyFiles = files.filter((file) => !isDocumentation(file) && (file.startsWith('scripts/') || file.startsWith('vitest') || file.startsWith('tsconfig') || file.startsWith('.github/workflows/') || ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'].includes(file)))
  const policy = hashFiles(root, policyFiles, 'game-agent-check-policy-v1')
  // Every runtime asset and manifest counts, including dynamic plugin patches, locales and example inputs.
  const runtimeFiles = files.filter((file) => !isDocumentation(file) && /^(packages|apps|examples)\//.test(file) && !file.includes('/tests/'))
  const runtime = hashFiles(root, runtimeFiles, policy)
  const sourceInput = hashFiles(root, [...files.filter((file) => file.includes('/tests/')), ...runtimeFiles], `${policy}:source:${source.join('\n')}`)
  const verification = Object.fromEntries((['linux', 'windows'] as const).map((platform) => [platform,
    hashFiles(root, files.filter((file) => file.includes('/tests/')), `${runtime}:${platform}:${JSON.stringify(packages)}:${JSON.stringify(integration[platform])}:${JSON.stringify(artifacts[platform])}:coverage=${options.coverage === true}`),
  ])) as Record<Platform, string>
  return {
    version: 1, base: commitOf(root, options.base), commit: commitOf(root, 'HEAD'), tree: treeOf(root),
    mode: full ? 'full' : 'affected', changed: [...changed], packages,
    reasons: full ? ['Full verification: explicit request or global input changed', ...global] : ['Changed packages and their transitive consumers (base and current graphs)'],
    static: staticGates(changed, full), source, integration, artifacts, platforms, omitted,
    smoke: executableChanges.length > 0 || full, coverage: options.coverage === true,
    fingerprints: { policy, runtime, source: sourceInput, verification },
  }
}

/** Accept only implemented CLI flags; the default compares local work with origin/main. */
export function planArguments(args: readonly string[]): { base: string; full: boolean; coverage: boolean; output?: string } {
  let base = 'origin/main'
  let full = false
  let coverage = false
  let output: string | undefined
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === '--full') full = true
    else if (arg === '--coverage') { coverage = true; full = true }
    else if (arg === '--base' || arg === '--output') {
      const value = args[++index]
      if (value === undefined || value.startsWith('-')) throw new Error(`${arg} requires a value`)
      if (arg === '--base') base = value
      else output = value
    } else throw new Error(`Unknown plan argument: ${arg}`)
  }
  return { base, full, coverage, ...(output === undefined ? {} : { output }) }
}

export { readPlan } from './contracts.ts'

if (import.meta.main) {
  const options = planArguments(process.argv.slice(2))
  const plan = createPlan(process.cwd(), options)
  const serialized = `${JSON.stringify(plan, null, 2)}\n`
  if (options.output !== undefined) writeFileSync(resolve(options.output), serialized)
  process.stdout.write(serialized)
  if (process.env.GITHUB_OUTPUT !== undefined) {
    const matrix = { include: plan.platforms.map((platform) => ({ platform, os: platform === 'linux' ? 'ubuntu-latest' : 'windows-latest' })) }
    appendFileSync(process.env.GITHUB_OUTPUT, `certify=${plan.platforms.length > 0}\nmatrix=${JSON.stringify(matrix)}\nlinux=${plan.platforms.includes('linux')}\nwindows=${plan.platforms.includes('windows')}\nsmoke=${plan.smoke}\n`)
  }
}
