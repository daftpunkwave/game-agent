/**
 * Responsibilities: Configure the end-to-end suites (`*.e2e.ts`), which the default Vitest run does not collect.
 * Contracts: Collects every `.e2e.ts` file under a package or application `tests/` directory, with the source
 * resolution, decorator transform, and setup file of `vitest.config.ts`. A gitignored root `.env`, when present, is loaded into
 * the environment first, for suites that read a model credential (`MODEL_API_KEY`, `MODEL_BASE_URL`). Each suite
 * skips itself when what it needs is missing: built `lib/` output, a credential, an operating system sandbox backend,
 * a packaged runtime, or reference servers. `GAME_AGENT_E2E_MAX_WORKERS` bounds file parallelism (default 4; 1 runs
 * the files one at a time).
 * Constraints: Runs on demand with `pnpm exec vitest run --config vitest.e2e.config.ts`; continuous integration does
 * not run it. Every file runs in a forked worker with `--experimental-vm-modules`, which the suites that load modules
 * through the VM API need. Real model calls get long deadlines and two retries for transient provider failures.
 */
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import base from './vitest.config.ts'

try {
  process.loadEnvFile(fileURLToPath(new URL('.env', import.meta.url)))
} catch {
  // Without a root .env, suites read credentials from the process environment.
}

// Keyless suites boot profiles and plugin trees that mount the Messages adapter but answer from scripted or mock
// models, so no request leaves the machine; the adapter still needs an endpoint to configure. Without a credential,
// give it an unroutable one. With a credential, the endpoint must come from the caller.
const isUnset = (value: string | undefined): boolean => value === undefined || value === ''
if (isUnset(process.env.MODEL_API_KEY) && isUnset(process.env.MODEL_BASE_URL)) process.env.MODEL_BASE_URL = 'http://127.0.0.1:9/'

const DEFAULT_E2E_MAX_WORKERS = 4

/**
 * Read the parallel-file bound from `GAME_AGENT_E2E_MAX_WORKERS`.
 * @returns the configured positive integer, or the default when the variable is unset or empty.
 */
function maxWorkersFromEnv(): number {
  const raw = process.env.GAME_AGENT_E2E_MAX_WORKERS
  if (raw === undefined || raw === '') return DEFAULT_E2E_MAX_WORKERS
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`GAME_AGENT_E2E_MAX_WORKERS must be a positive integer, got ${JSON.stringify(raw)}`)
  }
  return value
}

const maxWorkers = maxWorkersFromEnv()

export default defineConfig({
  // Reuse the default run's plugins and resolution; its test projects stay behind.
  plugins: base.plugins ?? [],
  resolve: base.resolve ?? {},
  ssr: base.ssr ?? {},
  test: {
    name: 'e2e',
    include: ['packages/*/*/tests/**/*.e2e.ts', 'apps/*/tests/**/*.e2e.ts'],
    exclude: ['**/node_modules/**'],
    environment: 'node',
    pool: 'forks',
    execArgv: ['--experimental-vm-modules'],
    setupFiles: ['./scripts/test-setup.ts'],
    testTimeout: 120_000,
    hookTimeout: 30_000,
    retry: 2,
    fileParallelism: maxWorkers > 1,
    maxWorkers,
  },
})
