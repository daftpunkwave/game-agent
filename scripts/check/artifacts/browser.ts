/**
 * Responsibilities: Install the browser required by the selected document-preview artifact suite.
 * Contracts: Unrelated plans do not download browsers; a selected suite fails if installation fails.
 * Constraints: Uses the repository's development-only Playwright CLI and never changes runtime dependencies.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { readPlan } from '../plan/contracts.ts'

const PREVIEW_SUITE = 'apps/web/tests/document-preview.e2e.ts'

/** Install Chromium only for a plan that will execute the browser artifact test. */
export function installSelectedBrowser(planPath: string): number {
  const plan = readPlan(planPath)
  if (!Object.values(plan.artifacts).some(files => files.includes(PREVIEW_SUITE))) return 0
  const require = createRequire(import.meta.url)
  const manifestPath = require.resolve('playwright/package.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { bin: { playwright: string } }
  const cli = resolve(dirname(manifestPath), manifest.bin.playwright)
  const result = spawnSync(process.execPath, [cli, 'install', ...(process.platform === 'linux' ? ['--with-deps'] : []), 'chromium'], {
    stdio: 'inherit', timeout: 10 * 60_000,
  })
  if (result.error !== undefined) throw result.error
  return result.status ?? 1
}

if (import.meta.main) {
  const [planPath, ...extra] = process.argv.slice(2)
  if (planPath === undefined || extra.length > 0) throw new Error('Usage: browser.ts <plan.json>')
  process.exitCode = installSelectedBrowser(planPath)
}
