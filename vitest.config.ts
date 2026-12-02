/**
 * Responsibilities: Configure the repository-wide Vitest run.
 * Contracts: Discovers tests under each package and application `tests/` directory. Workspace packages resolve
 * through the `@game-agent/source` export condition, so tests run against `src` and never need a build. Standard
 * decorators are lowered with the TypeScript compiler before Vite parses a file. Suites that load modules through
 * the VM API run in a separate lane with `--experimental-vm-modules`. Coverage writes `coverage/lcov.info`
 * when enabled by `--coverage` or `GAME_AGENT_COVERAGE=true`.
 * Constraints: Tests must stay order-independent. Every suite runs in a forked worker, because Node.js 24 can
 * abort in its CommonJS lexer inside worker threads. Suites that need POSIX process semantics are excluded on
 * Windows and run on Linux, as does one resolution matrix that does not complete on Windows; one real-PowerShell
 * suite that is unreliable on hosted Linux runners runs on Windows only there.
 */
import ts from 'typescript'
import { defineConfig, type Plugin } from 'vitest/config'

/** Export condition that maps every workspace package entry to its TypeScript source. */
const SOURCE_CONDITION = '@game-agent/source'

const DECORATOR_SYNTAX = /^\s*@[A-Za-z_$][\w$]*/m

/** Lower standard decorators with the TypeScript compiler; Vite's own TypeScript transform cannot parse them. */
function standardDecorators(): Plugin {
  return {
    name: 'game-agent-standard-decorators',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?', 1)[0] ?? id
      if (!/\.[cm]?tsx?$/.test(file) || !DECORATOR_SYNTAX.test(code)) return undefined
      const result = ts.transpileModule(code, {
        fileName: file,
        compilerOptions: {
          target: ts.ScriptTarget.ES2024,
          module: ts.ModuleKind.ESNext,
          ...(file.endsWith('x') ? { jsx: ts.JsxEmit.ReactJSX } : {}),
          sourceMap: true,
        },
      })
      return {
        code: result.outputText.replace(/\n?\/\/# sourceMappingURL=.*$/u, '\n'),
        map: result.sourceMapText ?? null,
      }
    },
  }
}

// `.tsx`: Client component specs, which select jsdom per file with a `@vitest-environment jsdom` comment.
const INCLUDE = ['packages/*/*/tests/**/*.{test,spec}.{ts,tsx}', 'apps/*/tests/**/*.{test,spec}.{ts,tsx}']

/** Suites that import modules through the VM API and need `--experimental-vm-modules`. */
const PROCESS_BOUND = [
  'packages/session/session-persistence-jsonl/tests/jsonl.spec.ts',
  'packages/subprocess/subprocess-local/tests/process-exit.spec.ts',
  'packages/subprocess/subprocess-local/tests/spawn.spec.ts',
  'packages/context/time-context/tests/time-context.spec.ts',
  'packages/boot/app-boot/tests/app-boot.spec.ts',
  'packages/workflow/workflow-ptc/tests/workflow-ptc.spec.ts',
  'packages/ptc-runtime/ptc-runtime-node/tests/imports.spec.ts',
]

/**
 * Suites excluded per platform: on Windows, those whose oracle is POSIX process behavior (Windows runs the
 * Windows-specific suites instead); on hosted Linux runners, one real-PowerShell suite that Windows covers.
 */
const PLATFORM_EXCLUDED = process.platform === 'win32'
  ? [
      'packages/subprocess/subprocess/tests/**/*.spec.ts',
      'packages/subprocess/subprocess-local/tests/local.spec.ts',
      'packages/subprocess/subprocess-local/tests/process-inspector.spec.ts',
      'packages/subprocess/subprocess-local/tests/spawn.spec.ts',
      'packages/subprocess/subprocess-local/tests/terminal.spec.ts',
      // Suites that need a real POSIX shell or POSIX sandbox backends (bubblewrap, Landlock, Seatbelt profiles).
      'packages/shell/bash-local/tests/**/*.spec.ts',
      'packages/shell/bash-sandbox/tests/**/*.spec.ts',
      'packages/shell/tool-bash/tests/**/*.spec.ts',
      'packages/terminal/terminal-bash/tests/**/*.spec.ts',
      'packages/sandbox/sandbox-local/tests/**/*.spec.ts',
      // The 4,800-case linked-package resolution matrix builds directory links in bulk; on Windows its forked
      // worker exits or stalls partway through. The resolution logic is platform-neutral and runs on Linux.
      'packages/boot/app-boot/tests/linked-resolution-matrix.spec.ts',
      // Hosted CI runners execute as an elevated administrator, who holds WRITE_DAC and WRITE_OWNER implicitly. These
      // suites verify ACL behavior for a standard user, so they run on developer machines but not on hosted runners.
      ...process.env.GITHUB_ACTIONS === 'true'
        ? [
            'packages/sandbox/sandbox-windows-acl/tests/diagnose-script.spec.ts',
            'packages/sandbox/sandbox-windows-acl/tests/runner.spec.ts',
          ]
        : [],
    ]
  : [
      // On hosted Linux runners the real-PowerShell composition run intermittently loses the start marker of a
      // command's output from the retained scrollback. Windows, where PowerShell is the native shell, runs it.
      ...process.env.GITHUB_ACTIONS === 'true'
        ? ['packages/shell/tool-pwsh-persistent/tests/loader-composition.spec.ts']
        : [],
    ]

/**
 * Per-test deadline. Hosted Windows runners need far longer than the 5-second default for the first SQLite or
 * process-backed case of a file, which pays the native binding and process start-up cost.
 */
const TEST_TIMEOUT_MS = process.platform === 'win32' && process.env.GITHUB_ACTIONS === 'true' ? 30_000 : 5_000

const shared = {
  plugins: [standardDecorators()],
  resolve: { conditions: [SOURCE_CONDITION, 'module', 'browser', 'development|production'] },
  ssr: {
    resolve: {
      conditions: [SOURCE_CONDITION, 'module', 'node', 'development|production'],
      externalConditions: [SOURCE_CONDITION],
    },
  },
}

export default defineConfig({
  ...shared,
  test: {
    coverage: {
      enabled: process.env.GAME_AGENT_COVERAGE === 'true',
      provider: 'v8',
      reporter: ['text-summary', 'lcovonly'],
      reportsDirectory: 'coverage',
      include: ['packages/*/*/src/**/*.{ts,tsx}', 'apps/*/src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.d.ts',
        'packages/test-support/**',
        'packages/core/session/src/known-event-types.ts',
        'packages/session/session-format-catalog/src/generated.ts',
        'packages/workflow/workflow-ptc/src/guest-source.ts',
      ],
    },
    projects: [
      {
        ...shared,
        test: {
          name: 'default',
          include: INCLUDE,
          exclude: ['**/node_modules/**', ...PROCESS_BOUND, ...PLATFORM_EXCLUDED],
          environment: 'node',
          pool: 'forks',
          testTimeout: TEST_TIMEOUT_MS,
          hookTimeout: Math.max(TEST_TIMEOUT_MS, 10_000),
          setupFiles: ['./scripts/test-setup.ts', './scripts/test-dom-environment.ts'],
        },
      },
      {
        ...shared,
        test: {
          name: 'process-bound',
          include: PROCESS_BOUND,
          exclude: ['**/node_modules/**', ...PLATFORM_EXCLUDED],
          environment: 'node',
          pool: 'forks',
          testTimeout: TEST_TIMEOUT_MS,
          hookTimeout: Math.max(TEST_TIMEOUT_MS, 10_000),
          execArgv: ['--experimental-vm-modules'],
          setupFiles: ['./scripts/test-setup.ts', './scripts/test-dom-environment.ts'],
        },
      },
    ],
  },
})
