/**
 * Responsibilities: Regress literal module references, dependency boundaries, SPDX policy evaluation, and documentation discovery.
 * Contracts: Uses node:test and isolated scratch Git workspaces to assert pure functions and complete checker exit codes and diagnostics.
 * Constraints: Uses existing dependencies only; never changes the repository Git state, installed dependencies, or authored documents.
 */
import { deepEqual, equal, ifError, match, ok, throws } from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { pathToFileURL } from 'node:url'
import { licenseAllowed } from '../../check-notices.ts'
import { discoverDocumentationFiles } from '../../doc-corpus.ts'
import { collectModuleReferences } from '../static/module-references.ts'

const ROOT = resolve(import.meta.dirname, '../../..')

function scratchDirectory(context: TestContext): string {
  const root = mkdtempSync(join(tmpdir(), 'game-agent-static-gates-'))
  context.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

function writeFixture(root: string, path: string, text: string): void {
  const full = join(root, path)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, text)
}

function gitFixture(context: TestContext): string {
  const root = scratchDirectory(context)
  execFileSync('git', ['init', '--quiet'], { cwd: root, stdio: 'pipe' })
  return root
}

function workspaceFixture(context: TestContext): string {
  const root = gitFixture(context)
  writeFixture(root, 'package.json', JSON.stringify({
    type: 'module',
    devDependencies: { 'root-test-tool': '1.0.0' },
  }))
  return root
}

function writePackage(root: string, group: string, name: string, source: string, manifest: Readonly<Record<string, unknown>> = {}): void {
  const dir = `packages/${group}/${name}`
  writeFixture(root, `${dir}/package.json`, JSON.stringify({
    name: `@game-agent/${name}`,
    exports: { '.': { '@game-agent/source': './src/index.ts', types: './lib/index.d.ts', default: './lib/index.js' } },
    ...manifest,
  }))
  writeFixture(root, `${dir}/src/index.ts`, source)
}

function runChecker(root: string, script: string, args: readonly string[] = []) {
  const result = spawnSync(process.execPath, [join(ROOT, 'scripts', script), ...args], { cwd: root, encoding: 'utf8' })
  ifError(result.error)
  return result
}

function assertBoundaryReport(root: string, packageCount: number, violations: readonly string[]): void {
  const result = runChecker(root, 'check-boundaries.ts')
  equal(result.status, violations.length === 0 ? 0 : 1, result.stderr)
  equal(result.stdout, `check:boundaries scanned ${packageCount} packages, ${violations.length} violation(s)\n`)
  equal(result.stderr, violations.map((violation) => `${violation}\n`).join(''))
}

const REFERENCE_FORMS = [
  { kind: 'load', label: 'static imports', render: (specifier: string) => `import {} from ${JSON.stringify(specifier)}` },
  { kind: 'load', label: 'side-effect imports', render: (specifier: string) => `import ${JSON.stringify(specifier)}` },
  { kind: 'load', label: 're-exports', render: (specifier: string) => `export * from ${JSON.stringify(specifier)}` },
  { kind: 'load', label: 'dynamic imports', render: (specifier: string) => `import(${JSON.stringify(specifier)}, { with: { type: 'json' } })` },
  { kind: 'load', label: 'require calls', render: (specifier: string) => `require(${JSON.stringify(specifier)})` },
  { kind: 'resolve', label: 'require.resolve calls', render: (specifier: string) => `require.resolve(${JSON.stringify(specifier)}, { paths: [] })` },
  { kind: 'resolve', label: 'import.meta.resolve calls', render: (specifier: string) => `import.meta.resolve(${JSON.stringify(specifier)})` },
  { kind: 'load', label: 'import-equals declarations', render: (specifier: string) => `import reference_${specifier.replace(/[^A-Za-z0-9]/g, '_')} = require(${JSON.stringify(specifier)})` },
] as const

test('the AST collector reports every literal module reference in source order', () => {
  const references = collectModuleReferences([
    "import value from 'static-import'",
    "import 'side-effect'",
    "export { value as renamed } from 'named-export'",
    "export * from 'star-export'",
    "export * as namespace from 'namespace-export'",
    "import('dynamic-import', { with: { type: 'json' } })",
    "require /* lookup */ ('required')",
    "require.resolve('require-resolved', { paths: [] })",
    "import.meta.resolve('meta-resolved')",
    "import Alias = require('import-equals')",
    'require(`template-literal`)',
    "declare module 'augmentation' {}",
  ].join('\n'))
  deepEqual(references, [
    ...['static-import', 'side-effect', 'named-export', 'star-export', 'namespace-export', 'dynamic-import', 'required']
      .map((specifier) => ({ specifier, kind: 'load', typeOnly: false })),
    ...['require-resolved', 'meta-resolved'].map((specifier) => ({ specifier, kind: 'resolve', typeOnly: false })),
    ...['import-equals', 'template-literal'].map((specifier) => ({ specifier, kind: 'load', typeOnly: false })),
    { specifier: 'augmentation', kind: 'augmentation', typeOnly: true },
  ])
})

test('the AST collector distinguishes erased type references from mixed runtime bindings', () => {
  const references = collectModuleReferences([
    "import type DefaultType from 'default-types'",
    "import type * as NamespaceTypes from 'namespace-types'",
    "import type { Type } from 'import-types'",
    "import { type Type as NamedType } from 'named-types'",
    "import { type Type, value } from 'mixed-import'",
    "import Default, { type Type } from 'default-runtime'",
    "import {} from 'empty-import'",
    "export type { Type } from 'export-types'",
    "export { type Type as NamedType } from 'named-export-types'",
    "export { type Type, value } from 'mixed-export'",
    "export type * from 'star-export-types'",
    "export type * as Types from 'namespace-export-types'",
    "export {} from 'empty-export'",
    "import type Alias = require('equals-types')",
    "type Imported = import('import-type').Type",
    "type ImportedNamespace = typeof import('typeof-import-type')",
  ].join('\n'))
  deepEqual(references.map(({ specifier, typeOnly, kind }) => [specifier, typeOnly, kind]), [
    ['default-types', true, 'load'],
    ['namespace-types', true, 'load'],
    ['import-types', true, 'load'],
    ['named-types', true, 'load'],
    ['mixed-import', false, 'load'],
    ['default-runtime', false, 'load'],
    ['empty-import', false, 'load'],
    ['export-types', true, 'load'],
    ['named-export-types', true, 'load'],
    ['mixed-export', false, 'load'],
    ['star-export-types', true, 'load'],
    ['namespace-export-types', true, 'load'],
    ['empty-export', false, 'load'],
    ['equals-types', true, 'load'],
    ['import-type', true, 'load'],
    ['typeof-import-type', true, 'load'],
  ])
})

test('the AST collector ignores comments, string contents, lookalike methods, and computed names', () => {
  deepEqual(collectModuleReferences([
    "// import 'commented-import'",
    "/* require('commented-require'); declare module 'commented-module' {} */",
    'const text = "import(\'string-import\'); require(\'string-require\')"',
    'const template = `require(\'template-text\')`',
    "const pattern = /require\\('regex-text'\\)/",
    "object.require('method-require')",
    "object.import('method-import')",
    "object.require.resolve('method-resolve')",
    "object.import.meta.resolve('method-meta')",
    'require(variable)',
    'require.resolve(variable)',
    "import.meta.resolve('computed-' + variable)",
    'import(`computed-${variable}`)',
  ].join('\n')), [])
})

test('the AST collector parses TSX and includes code inside template expressions', () => {
  deepEqual(collectModuleReferences([
    'const view = <div title="require(\'attribute-text\')">{import(\'jsx-module\')}</div>',
    'const rendered = `content ${require(\'template-expression\')}`',
  ].join('\n'), 'source.tsx'), [
    { specifier: 'jsx-module', kind: 'load', typeOnly: false },
    { specifier: 'template-expression', kind: 'load', typeOnly: false },
  ])
})

test('the AST collector tracks createRequire parents and lexical require bindings', () => {
  deepEqual(collectModuleReferences([
    "import { createRequire as makeRequire } from 'node:module'",
    'const sourceURL = import.meta.url',
    'const require = makeRequire(sourceURL)',
    "require('source-load')",
    "require.resolve('source-resolve')",
    '{',
    '  const fixtureRequire = makeRequire(fixtureParent)',
    "  fixtureRequire('fixture-load')",
    "  fixtureRequire.resolve('fixture-metadata/private')",
    "  import.meta.resolve('fixture-esm', fixtureParent)",
    '}',
    '{ const require = (value: string) => value; require("not-a-loader") }',
    "require('restored-source-load')",
    "makeRequire(import.meta.url)('direct-source-load')",
    "makeRequire(fixtureParent).resolve('direct-fixture-metadata')",
    "import.meta.resolve('current-parent', sourceURL)",
    "import.meta.resolve('source-url-parent', new URL('./caller.mjs', import.meta.url))",
  ].join('\n')), [
    { specifier: 'node:module', kind: 'load', typeOnly: false },
    { specifier: 'source-load', kind: 'load', typeOnly: false },
    { specifier: 'source-resolve', kind: 'resolve', typeOnly: false },
    { specifier: 'fixture-load', kind: 'load', typeOnly: false, externalParent: true },
    { specifier: 'fixture-metadata/private', kind: 'resolve', typeOnly: false, externalParent: true },
    { specifier: 'fixture-esm', kind: 'resolve', typeOnly: false, externalParent: true },
    { specifier: 'restored-source-load', kind: 'load', typeOnly: false },
    { specifier: 'direct-source-load', kind: 'load', typeOnly: false },
    { specifier: 'direct-fixture-metadata', kind: 'resolve', typeOnly: false, externalParent: true },
    { specifier: 'current-parent', kind: 'resolve', typeOnly: false },
    { specifier: 'source-url-parent', kind: 'resolve', typeOnly: false },
  ])
})

for (const form of REFERENCE_FORMS) {
  test(`applicable boundary policies apply to ${form.label}`, (context) => {
    const root = workspaceFixture(context)
    writePackage(root, 'transport', 'remote', 'export {}')
    writePackage(root, 'behavior', 'decision', [
      'undeclared-library', '@game-agent/remote/private', 'node:fs', '@modelcontextprotocol/sdk', '@game-agent/decision',
    ].map(form.render).join('\n'), {
      dependencies: { '@game-agent/remote': 'workspace:*', '@modelcontextprotocol/sdk': '1.0.0' },
    })
    const where = 'packages/behavior/decision/src/index.ts'
    assertBoundaryReport(root, 2, [
      `${where}: undeclared-library is imported but not declared in dependencies`,
      `${where}: @game-agent/remote/private is not an entry declared in the exports of @game-agent/remote`,
      `${where}: behavior packages must not depend on transport package @game-agent/remote`,
      `${where}: @game-agent/decision is a cognition package and must not import node:fs`,
      `${where}: @modelcontextprotocol/sdk may only be imported by transport, mcp packages`,
      ...form.kind === 'load' ? [`${where}: import files of the same package relatively, not as @game-agent/decision`] : [],
    ])
  })
}

for (const method of ['load', 'resolve'] as const) {
  test(`createRequire ${method} calls retain dependency, entry, layer, and dangerous-lookup policies`, (context) => {
    const root = workspaceFixture(context)
    writePackage(root, 'transport', 'remote', 'export {}')
    const render = (specifier: string) => `localRequire${method === 'resolve' ? '.resolve' : ''}(${JSON.stringify(specifier)})`
    writePackage(root, 'behavior', 'decision', [
      "import { createRequire } from 'node:module'",
      'const localRequire = createRequire(otherParent)',
      ...['undeclared-library', '@game-agent/remote/private', 'node:fs', '@modelcontextprotocol/sdk', '@game-agent/decision'].map(render),
    ].join('\n'), { dependencies: { '@game-agent/remote': 'workspace:*', '@modelcontextprotocol/sdk': '1.0.0' } })
    const where = 'packages/behavior/decision/src/index.ts'
    assertBoundaryReport(root, 2, [
      `${where}: undeclared-library is imported but not declared in dependencies`,
      `${where}: @game-agent/remote/private is not an entry declared in the exports of @game-agent/remote`,
      `${where}: behavior packages must not depend on transport package @game-agent/remote`,
      `${where}: @game-agent/decision is a cognition package and must not import node:fs`,
      `${where}: @modelcontextprotocol/sdk may only be imported by transport, mcp packages`,
      ...method === 'load' ? [`${where}: import files of the same package relatively, not as @game-agent/decision`] : [],
    ])
  })
}

test('augmentations count as dependency usage without becoming policy-checked imports', (context) => {
  const root = workspaceFixture(context)
  writePackage(root, 'transport', 'remote', 'export {}')
  writePackage(root, 'behavior', 'decision', [
    "declare module '@game-agent/remote/private' {}",
    "declare module '@modelcontextprotocol/sdk' {}",
    "declare module 'undeclared-augmentation/private' {}",
    "declare module 'node:fs' {}",
  ].join('\n'), {
    optionalDependencies: { '@game-agent/remote': 'workspace:*' },
    dependencies: { '@modelcontextprotocol/sdk': '1.0.0' },
  })
  assertBoundaryReport(root, 2, [])
})

test('commented and stringified references cannot hide an unused runtime declaration', (context) => {
  const root = workspaceFixture(context)
  writePackage(root, 'behavior', 'decision', [
    "// import 'unused-runtime'",
    "/* require('unused-runtime'); declare module 'unused-runtime' {} */",
    'const text = "require.resolve(\'unused-runtime\'); import(\'node:fs\')"',
    'const template = `import.meta.resolve(\'unused-runtime\')`',
  ].join('\n'), { dependencies: { 'unused-runtime': '1.0.0' } })
  assertBoundaryReport(root, 1, [
    'packages/behavior/decision/package.json: dependencies declares unused-runtime, but no source file imports, resolves, augments, or uses a service of it; declare it in devDependencies when only tests use it, otherwise remove it',
  ])
})

test('source module lookups accept declared optional dependencies', (context) => {
  const root = workspaceFixture(context)
  writePackage(root, 'util', 'optional', 'export {}')
  writePackage(root, 'util', 'consumer', "require.resolve('@game-agent/optional')", {
    optionalDependencies: { '@game-agent/optional': 'workspace:*' },
  })
  assertBoundaryReport(root, 2, [])
})

test('optional dependency edges participate in cycle detection', (context) => {
  const root = workspaceFixture(context)
  writePackage(root, 'util', 'first', "require('@game-agent/second')", {
    optionalDependencies: { '@game-agent/second': 'workspace:*' },
  })
  writePackage(root, 'util', 'second', "import('@game-agent/first')", {
    optionalDependencies: { '@game-agent/first': 'workspace:*' },
  })
  const result = runChecker(root, 'check-boundaries.ts')
  equal(result.status, 1, result.stderr)
  equal(result.stdout, 'check:boundaries scanned 2 packages, 1 violation(s)\n')
  ok([
    'dependency cycle: @game-agent/first -> @game-agent/second -> @game-agent/first\n',
    'dependency cycle: @game-agent/second -> @game-agent/first -> @game-agent/second\n',
  ].includes(result.stderr), result.stderr)
})

test('type-only imports, re-exports, import-equals, and import types may use package devDependencies', (context) => {
  const root = workspaceFixture(context)
  const dependencies = [
    'default-types', 'named-types', 'export-types', 'named-export-types', 'star-export-types', 'equals-types', 'import-types',
  ]
  writePackage(root, 'util', 'consumer', [
    "import type DefaultType from 'default-types'",
    "import { type Type } from 'named-types'",
    "export type { Type } from 'export-types'",
    "export { type Type } from 'named-export-types'",
    "export type * from 'star-export-types'",
    "import type Alias = require('equals-types')",
    "type Imported = import('import-types').Type",
  ].join('\n'), { devDependencies: Object.fromEntries(dependencies.map((name) => [name, '1.0.0'])) })
  assertBoundaryReport(root, 1, [])
})

test('mixed bindings and runtime lookups do not gain the type-only devDependency allowance', (context) => {
  const root = workspaceFixture(context)
  const dependencies = ['mixed-import', 'default-runtime', 'mixed-export', 'equals-runtime', 'required-runtime']
  writePackage(root, 'util', 'consumer', [
    "import { type Type, value } from 'mixed-import'",
    "import Default, { type Type } from 'default-runtime'",
    "export { type Type, value } from 'mixed-export'",
    "import Alias = require('equals-runtime')",
    "require('required-runtime')",
  ].join('\n'), { devDependencies: Object.fromEntries(dependencies.map((name) => [name, '1.0.0'])) })
  assertBoundaryReport(root, 1, dependencies.map((name) => `packages/util/consumer/src/index.ts: ${name} is imported but not declared in dependencies`))
})

test('type-only references still enforce cognition I/O policy', (context) => {
  const root = workspaceFixture(context)
  writePackage(root, 'behavior', 'decision', [
    "import type { Stats } from 'node:fs'",
    "type Socket = import('ws').WebSocket",
  ].join('\n'), { devDependencies: { ws: '1.0.0' } })
  assertBoundaryReport(root, 1, [
    'packages/behavior/decision/src/index.ts: @game-agent/decision is a cognition package and must not import node:fs',
    'packages/behavior/decision/src/index.ts: @game-agent/decision is a cognition package and must not import ws',
  ])
})

test('tests retain tooling, same-package, and exposed-source allowances for module lookups', (context) => {
  const root = workspaceFixture(context)
  writePackage(root, 'util', 'target', 'export {}', {
    exports: { '.': './src/index.ts', './src/*': './src/*' },
  })
  writeFixture(root, 'packages/util/target/src/internal.ts', 'export {}')
  writePackage(root, 'util', 'consumer', 'export {}', {
    devDependencies: { 'local-test-tool': '1.0.0', '@game-agent/target': 'workspace:*' },
  })
  writeFixture(root, 'packages/util/consumer/tests/consumer.test.ts', [
    ...REFERENCE_FORMS.flatMap((form) => ['root-test-tool', 'local-test-tool'].map(form.render)),
    "require.resolve('@game-agent/consumer')",
    "require('@game-agent/target/src/internal.ts')",
    "import.meta.resolve('node:fs')",
  ].join('\n'))
  assertBoundaryReport(root, 2, [])
})

for (const where of [
  'packages/boot/app-boot/tests/profile-resolution.spec.ts',
  'packages/boot/app-boot/tests/profile-resolution-service.spec.ts',
  'packages/boot/app-boot/tests/profile.spec.ts',
  'packages/boot/hmr/tests/package-manifest.spec.ts',
  'apps/cli/tests/resolved-profile-boot.spec.ts',
]) {
  test(`external fixture parents do not declare test-package dependencies in ${where}`, (context) => {
    const root = workspaceFixture(context)
    if (where.startsWith('apps/')) {
      writeFixture(root, 'apps/cli/package.json', JSON.stringify({ name: '@game-agent/cli', exports: { '.': './src/index.ts' } }))
      writeFixture(root, 'apps/cli/src/index.ts', 'export {}')
    } else {
      const [, group, name] = where.split('/')
      writePackage(root, group!, name!, 'export {}')
    }
    writeFixture(root, where, [
      "import { createRequire } from 'node:module'",
      "import 'prohibited-static-load'",
      'const require = createRequire(fixtureParent)',
      "require('fixture-library')",
      "require.resolve('fixture-library/private')",
      "createRequire(fixtureParent).resolve('fixture-metadata')",
      "import.meta.resolve('fixture-esm', fixtureParent)",
      "createRequire(import.meta.url)('prohibited-direct-load')",
      'const sourceParent = import.meta.url',
      'const sourceRequire = createRequire(sourceParent)',
      "sourceRequire('prohibited-source-load')",
      "sourceRequire.resolve('prohibited-source-resolve')",
      "import.meta.resolve('prohibited-default-resolve')",
      "import.meta.resolve('prohibited-current-resolve', sourceParent)",
      '{',
      '  const require = createRequire(import.meta.url)',
      "  require('prohibited-shadowed-load')",
      '}',
    ].join('\n'))
    assertBoundaryReport(root, 1, [
      'prohibited-static-load', 'prohibited-direct-load', 'prohibited-source-load', 'prohibited-source-resolve',
      'prohibited-default-resolve', 'prohibited-current-resolve', 'prohibited-shadowed-load',
    ].map((name) => `${where}: ${name} is imported but not declared in dependencies or devDependencies`))
  })
}

test('explicit parents alone cannot bypass dependency policy outside verified fixture tests', (context) => {
  const root = workspaceFixture(context)
  writePackage(root, 'boot', 'app-boot', 'export {}')
  const where = 'packages/boot/app-boot/tests/unrelated.spec.ts'
  writeFixture(root, where, [
    "import { createRequire } from 'node:module'",
    'const require = createRequire(fixtureParent)',
    "require('fixture-load')",
    "require.resolve('fixture-resolve')",
    "import.meta.resolve('fixture-esm', fixtureParent)",
  ].join('\n'))
  assertBoundaryReport(root, 1, ['fixture-load', 'fixture-resolve', 'fixture-esm']
    .map((name) => `${where}: ${name} is imported but not declared in dependencies or devDependencies`))
})

const SOURCE_BOOTSTRAPS = [
  ['packages/sandbox/sandbox-local/src/index.ts', ['tsx/esm/api']],
  ['packages/sdk/client/src/launch.ts', ['tsx/esm']],
  ['packages/session/session-persistence-jsonl/src/migration-verifier.ts', ['tsx/esm/api', 'tsx/cjs/api']],
  ['packages/subprocess/subprocess-local/src/runner-launch.ts', ['tsx/esm']],
] as const

for (const [where, specifiers] of SOURCE_BOOTSTRAPS) {
  test(`source-only bootstrap resolutions accept root-declared tsx without allowing loads in ${where}`, (context) => {
    const root = workspaceFixture(context)
    writeFixture(root, 'package.json', JSON.stringify({ type: 'module', devDependencies: { tsx: '1.0.0' } }))
    const [, group, name] = where.split('/')
    writePackage(root, group!, name!, 'export {}')
    writeFixture(root, where, [
      ...specifiers.map((specifier) => `import.meta.resolve(${JSON.stringify(specifier)})`),
      `require(${JSON.stringify(specifiers[0])})`,
      `import(${JSON.stringify(specifiers[0])})`,
      "import.meta.resolve('tsx/private')",
    ].join('\n'))
    assertBoundaryReport(root, 1, Array.from({ length: 3 }, () => `${where}: tsx is imported but not declared in dependencies`))
  })
}

test('source bootstrap tooling allowance requires both the exact file and root declaration', (context) => {
  const root = workspaceFixture(context)
  writePackage(root, 'sdk', 'client', 'export {}')
  const allowedFile = 'packages/sdk/client/src/launch.ts'
  writeFixture(root, allowedFile, "import.meta.resolve('tsx/esm')")
  assertBoundaryReport(root, 1, [`${allowedFile}: tsx is imported but not declared in dependencies`])
  writeFixture(root, 'package.json', JSON.stringify({ type: 'module', devDependencies: { tsx: '1.0.0' } }))
  writeFixture(root, allowedFile, 'export {}')
  const otherFile = 'packages/sdk/client/src/unrelated.ts'
  writeFixture(root, otherFile, "import.meta.resolve('tsx/esm')")
  assertBoundaryReport(root, 1, [`${otherFile}: tsx is imported but not declared in dependencies`])
})

test('a Host CLI resolves declared Node-client command metadata without importing Client code', (context) => {
  const root = workspaceFixture(context)
  writePackage(root, 'client', 'node-command', 'export {}', {
    gameAgent: { client: { platform: 'node' } },
    bin: { command: './lib/bin.js' },
    exports: { '.': { '@game-agent/source': './src/index.ts', default: './lib/index.js' }, './package.json': './package.json' },
  })
  writeFixture(root, 'packages/client/node-command/tsconfig.json', '{"extends":"../../../tsconfig.base.client-node.json"}')
  writeFixture(root, 'packages/client/node-command/src/bin.ts', '#!/usr/bin/env node\nexport {}\n')
  writeFixture(root, 'apps/cli/package.json', JSON.stringify({ name: '@game-agent/cli', dependencies: { '@game-agent/node-command': 'workspace:*' } }))
  const file = 'apps/cli/src/commands/attach.ts'
  writeFixture(root, file, 'import.meta.resolve("@game-agent/node-command/package.json")\n')
  assertBoundaryReport(root, 2, [])
  writeFixture(root, file, 'import "@game-agent/node-command"\n')
  const imported = runChecker(root, 'check-boundaries.ts')
  equal(imported.status, 1)
  match(imported.stderr, /apps packages must not depend on client package/)
  writeFixture(root, 'package.json', '{"type":"module","devDependencies":{"tsx":"1.0.0"}}')
  writeFixture(root, file, 'import.meta.resolve("@game-agent/node-command/package.json"); import.meta.resolve("tsx/esm")\n')
  assertBoundaryReport(root, 2, [])
})

test('own-package runner resolution respects exports while genuine loads remain relative', (context) => {
  const root = workspaceFixture(context)
  writePackage(root, 'util', 'consumer', [
    "import.meta.resolve('@game-agent/consumer/runner')",
    "require.resolve('@game-agent/consumer/runner')",
    "require('@game-agent/consumer/runner')",
    "import.meta.resolve('@game-agent/consumer/private')",
    "import.meta.resolve('@game-agent/consumer/src/private.ts')",
  ].join('\n'), { exports: { '.': './src/index.ts', './runner': './src/runner.ts', './src/*': './src/*' } })
  const where = 'packages/util/consumer/src/index.ts'
  assertBoundaryReport(root, 1, [
    `${where}: import files of the same package relatively, not as @game-agent/consumer/runner`,
    `${where}: @game-agent/consumer/private is not an entry declared in the exports of @game-agent/consumer`,
    `${where}: @game-agent/consumer/src/private.ts is not an entry declared in the exports of @game-agent/consumer`,
  ])
})

test('ACL source launch resolves only its verified runner and never permits deep source loads', (context) => {
  const root = workspaceFixture(context)
  writePackage(root, 'sandbox', 'sandbox-windows-acl', 'export {}', {
    exports: { '.': './src/index.ts', './runner': './src/runner.ts', './src/*': './src/*' },
  })
  writePackage(root, 'sandbox', 'sandbox-local', [
    "import.meta.resolve('@game-agent/sandbox-windows-acl/runner')",
    "import.meta.resolve('@game-agent/sandbox-windows-acl/src/runner.ts')",
    "require('@game-agent/sandbox-windows-acl/src/runner.ts')",
    "import('@game-agent/sandbox-windows-acl/src/runner.ts')",
    "import.meta.resolve('@game-agent/sandbox-windows-acl/src/private.ts')",
  ].join('\n'), { dependencies: { '@game-agent/sandbox-windows-acl': 'workspace:*' } })
  const where = 'packages/sandbox/sandbox-local/src/index.ts'
  assertBoundaryReport(root, 2, ['runner', 'runner', 'private']
    .map((name) => `${where}: @game-agent/sandbox-windows-acl/src/${name}.ts is not an entry declared in the exports of @game-agent/sandbox-windows-acl`))
  writeFixture(root, where, "import.meta.resolve('@game-agent/sandbox-windows-acl/src/runner.ts')")
  writePackage(root, 'sandbox', 'sandbox-windows-acl', 'export {}', { exports: { '.': './src/index.ts', './runner': './src/runner.ts' } })
  assertBoundaryReport(root, 2, [
    `${where}: @game-agent/sandbox-windows-acl/src/runner.ts is not an entry declared in the exports of @game-agent/sandbox-windows-acl`,
  ])
})

const ALLOWED_LICENSES = new Set(['MIT', 'ISC', 'Apache-2.0', 'GPL-2.0+', '0BSD'])

test('SPDX AND and OR evaluation preserves precedence and parentheses', () => {
  const cases: readonly (readonly [string, boolean])[] = [
    ['MIT', true],
    ['GPL-3.0-only', false],
    ['MIT AND ISC', true],
    ['MIT AND GPL-3.0-only', false],
    ['MIT OR GPL-3.0-only', true],
    ['GPL-3.0-only OR MIT', true],
    ['GPL-3.0-only OR LGPL-3.0-only', false],
    ['GPL-3.0-only AND MIT OR ISC', true],
    ['MIT OR GPL-3.0-only AND ISC', true],
    ['(MIT OR GPL-3.0-only) AND GPL-3.0-only', false],
    ['(GPL-3.0-only OR MIT) AND (ISC OR GPL-3.0-only)', true],
    ['MIT AND (ISC OR GPL-3.0-only)', true],
    ['GPL-3.0-only AND (ISC OR MIT)', false],
    ['((MIT))', true],
    ['(\nMIT\tAND\tISC\n) OR GPL-3.0-only', true],
    ['GPL-2.0+', true],
    ['0BSD', true],
  ]
  for (const [expression, expected] of cases) equal(licenseAllowed(expression, ALLOWED_LICENSES), expected, expression)
})

test('unsupported and malformed SPDX expressions fail closed even after an allowed OR branch', () => {
  for (const expression of [
    '', '   ', '()', 'MIT OR', 'OR MIT', 'MIT AND', 'MIT AND OR ISC', '(MIT OR ISC', 'MIT OR ISC)',
    '(MIT)(ISC)', 'MIT ISC', 'MIT OR ()', 'MIT WITH Classpath-exception-2.0',
    'MIT OR (GPL-2.0 WITH Classpath-exception-2.0)', 'MIT OR ISC XOR Apache-2.0', 'MIT OR &ISC',
    'MIT OR ISC+extra', 'MIT OR "ISC"', 'MIT OR (AND ISC)', 'MIT OR ISC trailing', 'MIT | ISC',
    'MIT || ISC', 'MIT or ISC', 'MIT AND AND ISC', 'MIT++',
  ]) {
    equal(licenseAllowed(expression, ALLOWED_LICENSES), false, expression)
  }
  equal(licenseAllowed('MIT WITH Classpath-exception-2.0', new Set(['MIT WITH Classpath-exception-2.0'])), false)
})

function noticesFixture(context: TestContext, licenses: Readonly<Record<string, string>>): string {
  const root = workspaceFixture(context)
  const dependencies = Object.fromEntries(Object.keys(licenses).map((name) => [name, '1.0.0']))
  writePackage(root, 'util', 'consumer', 'export {}', { dependencies })
  writeFixture(root, '.github/dependency-review-config.yml', 'allow-licenses:\n  - MIT\n  - ISC\n')
  writeFixture(root, 'THIRD_PARTY_NOTICES.md', [
    '# Third-party notices', '', '## Runtime dependencies', '', '| Package | License | Used by |', '|---|---|---|',
    ...Object.entries(licenses).map(([name, license]) => `| \`${name}\` | ${license} | \`packages/util/consumer\` |`),
    '', '## Other notices', '', 'Preserved content.', '',
  ].join('\n'))
  for (const [name, license] of Object.entries(licenses)) {
    writeFixture(root, `packages/util/consumer/node_modules/${name}/package.json`, JSON.stringify({ name, license }))
  }
  return root
}

test('the notices checker rejects a denied conjunction outside an allowed parenthesized alternative', (context) => {
  const expression = '(MIT OR GPL-3.0-only) AND GPL-3.0-only'
  const root = noticesFixture(context, { 'licensed-runtime': expression })
  const result = runChecker(root, 'check-notices.ts')
  equal(result.status, 1, result.stderr)
  equal(result.stdout, 'check:notices checked 1 runtime dependencies, 1 problem(s)\n')
  equal(result.stderr, `licensed-runtime: license ${expression} is not in allow-licenses of .github/dependency-review-config.yml\n`)
})

test('the notices checker retains all runtime manifest sections and ignores development dependencies', (context) => {
  const root = noticesFixture(context, { 'licensed-runtime': 'MIT', 'optional-runtime': 'ISC', 'peer-runtime': 'MIT AND (ISC OR GPL-3.0-only)' })
  writePackage(root, 'util', 'consumer', 'export {}', {
    dependencies: { 'licensed-runtime': '1.0.0' },
    optionalDependencies: { 'optional-runtime': '1.0.0' },
    peerDependencies: { 'peer-runtime': '1.0.0' },
    devDependencies: { 'uninstalled-development-tool': '1.0.0' },
  })
  const result = runChecker(root, 'check-notices.ts')
  equal(result.status, 0, result.stderr)
  equal(result.stdout, 'check:notices checked 3 runtime dependencies, 0 problem(s)\n')
  equal(result.stderr, '')
})

test('sync:notices rewrites only the table and still enforces the license policy', (context) => {
  const expression = '(MIT OR GPL-3.0-only) AND GPL-3.0-only'
  const root = noticesFixture(context, { 'licensed-runtime': expression })
  const path = join(root, 'THIRD_PARTY_NOTICES.md')
  const before = readFileSync(path, 'utf8')
  writeFileSync(path, before.replace(expression, 'WRONG').replace('`packages/util/consumer`', '`wrong-user`'))
  const result = runChecker(root, 'check-notices.ts', ['--write'])
  equal(result.status, 1, result.stderr)
  equal(result.stdout, 'check:notices checked 1 runtime dependencies, 1 problem(s)\n')
  equal(result.stderr, `licensed-runtime: license ${expression} is not in allow-licenses of .github/dependency-review-config.yml\n`)
  equal(readFileSync(path, 'utf8'), before)
})

test('importing checker modules neither executes checks nor honors the --write CLI option', (context) => {
  const root = scratchDirectory(context)
  const source = ['check-boundaries.ts', 'check-notices.ts']
    .map((script) => `await import(${JSON.stringify(pathToFileURL(join(ROOT, 'scripts', script)).href)})`)
    .join('\n')
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', source, '--', '--write'], { cwd: root, encoding: 'utf8' })
  ifError(result.error)
  equal(result.status, 0, result.stderr)
  equal(result.stdout, '')
  equal(result.stderr, '')
  deepEqual(readdirSync(root), [])
})

test('Git documentation discovery includes tracked and non-ignored untracked project documents', (context) => {
  const root = gitFixture(context)
  writeFixture(root, '.gitignore', '*.local\n*.local/\n*.local.md\nignored.md\ndocs/tracked.md\nnode_modules/\nlib/\n.cache/\n')
  for (const path of [
    'README.md', 'README.zh.md', 'README.i18n.yaml', '.workbuddy/README.md',
    'docs/tracked.md', 'docs/deleted.md', 'docs/new draft.md', 'docs/new draft.i18n.yaml',
    'packages/util/consumer/README.md', 'scripts/notes.md', 'docs/data.json', 'ignored.md',
    '.workbuddy/docs.local/private.md', '.workbuddy/docs.local/private.i18n.yaml', 'AGENTS.local.md',
    'node_modules/vendor/README.md', 'lib/tracked.md', '.cache/report.md', 'docs/excluded.md',
  ]) writeFixture(root, path, 'fixture\n')
  writeFixture(root, '.git/info/exclude', 'docs/excluded.md\n')
  execFileSync('git', ['add', '--', 'README.md', 'docs/deleted.md'], { cwd: root, stdio: 'pipe' })
  execFileSync('git', ['add', '--force', '--', 'docs/tracked.md', 'lib/tracked.md'], { cwd: root, stdio: 'pipe' })
  unlinkSync(join(root, 'docs/deleted.md'))
  const sorted = (paths: string[]) => paths.sort((a, b) => a.localeCompare(b))
  deepEqual(discoverDocumentationFiles(root), {
    allMarkdown: sorted([
      '.workbuddy/README.md', 'README.md', 'README.zh.md', 'docs/tracked.md', 'docs/new draft.md',
      'packages/util/consumer/README.md', 'scripts/notes.md',
    ]),
    pairingScopeFiles: sorted([
      '.workbuddy/README.md', 'README.md', 'README.zh.md', 'README.i18n.yaml', 'docs/tracked.md',
      'docs/new draft.md', 'docs/new draft.i18n.yaml', 'packages/util/consumer/README.md',
    ]),
  })
})

test('non-Git documentation fixtures retain deliberate directory discovery and output exclusions', (context) => {
  const root = scratchDirectory(context)
  for (const path of [
    'README.md', 'docs/guide.md', 'docs/guide.i18n.yaml', 'scripts/notes.md',
    'node_modules/vendor/README.md', 'lib/output.md', 'dist/output.md', 'coverage/report.md', '.cache/report.md',
  ]) writeFixture(root, path, 'fixture\n')
  deepEqual(discoverDocumentationFiles(root), {
    allMarkdown: ['docs/guide.md', 'README.md', 'scripts/notes.md'],
    pairingScopeFiles: ['docs/guide.i18n.yaml', 'docs/guide.md', 'README.md'],
  })
})

test('documentation discovery propagates genuine Git errors instead of walking the repository', (context) => {
  const root = gitFixture(context)
  writeFixture(root, 'README.md', 'fixture\n')
  writeFixture(root, '.git/config', '[broken\n')
  throws(() => discoverDocumentationFiles(root), /bad config line/)
})

test('a broken Git worktree marker is not treated as a non-Git fixture', (context) => {
  const root = scratchDirectory(context)
  writeFixture(root, 'README.md', 'fixture\n')
  writeFixture(root, '.git', 'gitdir: missing-checkout\n')
  throws(() => discoverDocumentationFiles(root), (error: unknown) => {
    ok(error instanceof Error)
    const failure = error as Error & { status: number; stderr: string }
    equal(failure.status, 128)
    match(failure.stderr, /^fatal: (?:not a git repository:|gitfile does not point to a valid repository:)/)
    return true
  })
})
