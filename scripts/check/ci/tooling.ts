/**
 * Responsibilities: Discover and run the lightweight repository-checker regression tests.
 * Contracts: Runs node:test files under scripts/check/tests, without the expensive coverage uploader harness.
 * Constraints: Does not build packages or invoke application suites. No broad --pass-with-no-tests escape hatch.
 */
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const root = process.cwd()
const files = readdirSync(resolve(root, 'scripts/check/tests')).filter((file) => file.endsWith('.test.ts')).sort()
if (files.length === 0) throw new Error('No checker regression tests were discovered')
const result = spawnSync(process.execPath, ['--test', ...files.map((file) => resolve(root, 'scripts/check/tests', file))], { cwd: root, stdio: 'inherit', timeout: 120_000 })
if (result.error !== undefined) throw result.error
process.exitCode = result.status ?? 1
