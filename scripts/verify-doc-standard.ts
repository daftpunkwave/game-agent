/**
 * Responsibilities: Verify documentation coverage across packages, groups, and required directories, plus YAML frontmatter `kind`/`description` and required template sections.
 * Contracts: Derives expected `kind` (`package-group`, `package-bundle`, `package-library`, `package-reference`) mechanically from `package.json` and `src/` files; checks both English and Chinese READMEs and exits with code 1 on any violation.
 * Constraints: Uses Node.js built-ins and `scripts/markdown-parser.ts` only; updates to library classification or exemption lists stay coupled to actual source contracts.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { extractH2SectionBody, parseMarkdownDocument } from './markdown-parser.ts'

const root = resolve(import.meta.dirname, '..')

const REQUIRED_DIRECTORY_READMES = [
  'apps/README.md',
  'apps/cli/README.md',
  'apps/web/README.md',
  'docs/README.md',
  'docs/i18n/README.md',
  'docs/cookbook/README.md',
  'docs/subsystems/README.md',
  'docs/user/README.md',
  'examples/README.md',
  'examples/simulated-farm/README.md',
  'examples/local-mcp-game/README.md',
  'examples/simulated-game-server/README.md',
  'scripts/README.md',
  '.github/WORKFLOWS.md',
  '.agents/README.md',
] as const

/** Audited library packages without a kernel plugin entry (`apply`, default service export, or `Service` subclass). */
export const PACKAGE_LIBRARIES = new Set<string>([
  'packages/behavior/behavior-tree',
  'packages/boot/app-boot',
  'packages/boot/cmdline',
  'packages/client/attach',
  'packages/client/store',
  'packages/core/agent-runtime',
  'packages/core/decision',
  'packages/core/scope',
  'packages/fleet/fleet',
  'packages/fs/fs-patch',
  'packages/identity/anonymous-user-id',
  'packages/kernel/kernel',
  'packages/kernel/kit',
  'packages/kernel/schema',
  'packages/llm/llm-messages',
  'packages/llm/model-openai-compatible',
  'packages/native/system',
  'packages/protocol/contracts',
  'packages/protocol/gateway',
  'packages/protocol/inbox',
  'packages/protocol/intent-ledger',
  'packages/sandbox/sandbox-windows-acl',
  'packages/sdk/client',
  'packages/sdk/protocol',
  'packages/session/session-format',
  'packages/session/session-format-catalog',
  'packages/session/session-format-v0-to-v1',
  'packages/session/session-format-v1-to-v2',
  'packages/session/session-format-v2-to-v3',
  'packages/session/session-format-v3-to-v4',
  'packages/session/session-run-events',
  'packages/session/session-telemetry',
  'packages/subprocess/win32-process',
  'packages/telemetry/trace',
  'packages/test-support/agent-loop-testkit',
  'packages/test-support/llm-mock-server',
  'packages/test-support/loader-smoke',
  'packages/test-support/remote-mock',
  'packages/test-support/session-snapshot',
  'packages/test-support/tool-testkit',
  'packages/transport/mcp-game-server',
  'packages/transport/simulated-game',
  'packages/transport/simulated-game-server',
  'packages/transport/transport-mcp',
  'packages/transport/transport-simulated',
  'packages/typert/generator',
  'packages/typert/protocol',
  'packages/util/atomic-write',
  'packages/util/brand',
  'packages/util/chunked-list',
  'packages/util/code-language',
  'packages/util/crypto',
  'packages/util/deque',
  'packages/util/error',
  'packages/util/file-drag',
  'packages/util/home-paths',
  'packages/util/http-proxy',
  'packages/util/launch-environment',
  'packages/util/lazy-require',
  'packages/util/native-command',
  'packages/util/output-retention',
  'packages/util/package-manifest',
  'packages/util/ports',
  'packages/util/ripgrep',
  'packages/util/text-search',
  'packages/util/time',
  'packages/util/timeout',
  'packages/util/values',
  'packages/util/workspace-path',
])

/** Generic model-agnostic libraries audited to omit `## Model Experience` or use the short sentence form. */
const NO_LIMITATIONS = new Set<string>([
  'packages/util/brand',
  'packages/util/error',
])

const FORBIDDEN_FRONTMATTER_KEYS = ['name', 'audience', 'tags', 'i18n'] as const

function expectedKindForPackage(pkgDir: string): 'package-bundle' | 'package-library' | 'package-reference' {
  const manifestPath = resolve(root, pkgDir, 'package.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    gameAgent?: { bundle?: { patch?: unknown } }
  }
  if (manifest.gameAgent?.bundle?.patch !== undefined) return 'package-bundle'
  if (PACKAGE_LIBRARIES.has(pkgDir)) return 'package-library'
  return 'package-reference'
}

function checkFrontmatter(
  file: string,
  expectedKind: string,
  violations: string[],
): void {
  const content = readFileSync(resolve(root, file), 'utf8')
  const parsed = parseMarkdownDocument(content)
  if (parsed.frontmatter === undefined) {
    violations.push(`${file}: missing YAML frontmatter with description and kind`)
    return
  }
  const desc = parsed.frontmatter.fields.get('description')
  if (desc === undefined || desc.trim() === '') {
    violations.push(`${file}: frontmatter description must be a non-empty string`)
  }
  const kind = parsed.frontmatter.fields.get('kind')
  if (kind !== expectedKind) {
    violations.push(`${file}: frontmatter kind is ${JSON.stringify(kind)}, expected ${JSON.stringify(expectedKind)}`)
  }
  for (const key of FORBIDDEN_FRONTMATTER_KEYS) {
    if (parsed.frontmatter.fields.has(key)) {
      violations.push(`${file}: frontmatter key "${key}" is forbidden`)
    }
  }
}

function checkGroupReadme(file: string, expectedKind: string, violations: string[]): void {
  if (!existsSync(resolve(root, file))) {
    violations.push(`${file}: missing group README`)
    return
  }
  checkFrontmatter(file, expectedKind, violations)
  const content = readFileSync(resolve(root, file), 'utf8').replaceAll('\r\n', '\n')
  const zh = file.endsWith('.zh.md')
  const required = zh
    ? [/^## 概述$/m, /^## 目录$/m, /^## Dev Note$|^## 开发备注$/m]
    : [/^## Summary$/m, /^## Table of Contents$/m, /^## Dev Note$/m]
  for (const pattern of required) {
    if (!pattern.test(content)) violations.push(`${file}: missing required section matching ${pattern}`)
  }
}

function checkPackageReadme(pkgDir: string, file: string, expectedKind: string, violations: string[]): void {
  if (!existsSync(resolve(root, file))) {
    violations.push(`${file}: missing package README`)
    return
  }
  checkFrontmatter(file, expectedKind, violations)
  const content = readFileSync(resolve(root, file), 'utf8').replaceAll('\r\n', '\n')
  const zh = file.endsWith('.zh.md')
  const required = zh
    ? [/^## 概述$/m, /^## 目录$/m, /^## 使用本包$/m, /^## 理解实现$/m, /^## 模型体验$/m]
    : [/^## Summary$/m, /^## Table of Contents$/m, /^## Use this package$/m, /^## Understand the implementation$/m, /^## Model Experience$/m]
  for (const pattern of required) {
    if (!pattern.test(content)) violations.push(`${file}: missing required section matching ${pattern}`)
  }

  const modelBody = extractH2SectionBody(content, zh ? '模型体验' : 'Model Experience')
  if (modelBody !== undefined) {
    const hasCanonical = (zh ? /#### 模型看到什么/ : /#### What the model sees/).test(modelBody)
    const hasShort = (zh ? /#### KV Cache 影响/ : /#### KV Cache effect/).test(modelBody)
    if (!hasCanonical && !hasShort) {
      violations.push(`${file}: Model Experience must contain canonical subheadings or a short summary with KV Cache effect`)
    }
  }

  if (!NO_LIMITATIONS.has(pkgDir)) {
    const limHeading = zh ? '已知限制与延期工作' : 'Known Limitations and Deferred Work'
    const limBody = extractH2SectionBody(content, limHeading)
    if (limBody === undefined) {
      violations.push(`${file}: missing \`## ${limHeading}\``)
    } else if (!/^- /m.test(limBody)) {
      violations.push(`${file}: \`## ${limHeading}\` must list at least one \`- \` bullet`)
    }
    if (!/^### (?:Dev Note|开发备注)$/m.test(content)) {
      violations.push(`${file}: missing \`### ${zh ? '开发备注' : 'Dev Note'}\``)
    }
  } else if (!/^## (?:Dev Note|开发备注)$/m.test(content)) {
    violations.push(`${file}: missing \`## ${zh ? '开发备注' : 'Dev Note'}\``)
  }
}

function main(): number {
  const violations: string[] = []
  let checked = 0

  for (const rel of REQUIRED_DIRECTORY_READMES) {
    const zh = rel.replace(/\.md$/, '.zh.md')
    if (!existsSync(resolve(root, rel))) violations.push(`${rel}: missing required directory README`)
    if (!existsSync(resolve(root, zh))) violations.push(`${zh}: missing Chinese directory README`)
    checked += 1
  }

  checkGroupReadme('packages/README.md', 'package-group', violations)
  checkGroupReadme('packages/README.zh.md', 'package-group', violations)
  checked += 1

  const packagesRoot = join(root, 'packages')
  for (const group of readdirSync(packagesRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!group.isDirectory()) continue
    const groupDir = `packages/${group.name}`
    checkGroupReadme(`${groupDir}/README.md`, 'package-group', violations)
    checkGroupReadme(`${groupDir}/README.zh.md`, 'package-group', violations)
    checked += 1

    const absGroup = join(packagesRoot, group.name)
    for (const pkg of readdirSync(absGroup, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!pkg.isDirectory()) continue
      const pkgDir = `${groupDir}/${pkg.name}`
      if (!existsSync(resolve(root, pkgDir, 'package.json'))) continue
      const expectedKind = expectedKindForPackage(pkgDir)
      checkPackageReadme(pkgDir, `${pkgDir}/README.md`, expectedKind, violations)
      checkPackageReadme(pkgDir, `${pkgDir}/README.zh.md`, expectedKind, violations)
      checked += 1
    }
  }

  for (const v of violations) process.stderr.write(`${v}\n`)
  process.stdout.write(`verify-doc-standard: checked ${checked} doc surfaces, ${violations.length} violation(s)\n`)
  return violations.length === 0 ? 0 : 1
}

if (import.meta.main) process.exitCode = main()
