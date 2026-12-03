/**
 * Responsibilities: Isolate the compiled-export smoke from inherited Node source-resolution and preload settings.
 * Contracts: Launches a plain Node child with only system environment values; missing outputs or child failures fail.
 * Constraints: The export checker is unchanged as the assertion owner; no model, loader or source condition is inherited.
 */
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { smokeEnvironment } from './final-smoke.ts'

const result = spawnSync(process.execPath, [resolve('scripts/check-smoke.ts')], {
  cwd: process.cwd(), env: smokeEnvironment(process.env), stdio: 'inherit', timeout: 120_000, killSignal: 'SIGKILL',
})
if (result.error !== undefined) throw result.error
process.exitCode = result.status ?? 1
