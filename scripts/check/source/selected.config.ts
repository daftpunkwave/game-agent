/**
 * Responsibilities: Feed an exact selected suite list into Vitest without exceeding Windows command-line limits.
 * Contracts: Reads a persisted plan and lane from environment variables; preserves source transform and VM isolation.
 * Constraints: No root .env, real model credentials or implicit broad test discovery; paths are config data, not argv.
 */
import { defineConfig } from 'vitest/config'
import base from '../../../vitest.config.ts'
import { readPlan } from '../plan/contracts.ts'
import { platformExclusion, PROCESS_BOUND } from './suites.ts'
import type { Platform } from '../plan/contracts.ts'

const planPath = process.env.GAME_AGENT_CHECK_PLAN
const lane = process.env.GAME_AGENT_CHECK_LANE
if (planPath === undefined || !['source', 'integration', 'artifacts'].includes(lane ?? '')) throw new Error('Selected test config requires GAME_AGENT_CHECK_PLAN and GAME_AGENT_CHECK_LANE')
const plan = readPlan(planPath)
const platform: Platform = process.platform === 'win32' ? 'windows' : 'linux'
const files = (lane === 'source' ? plan.source : plan[lane as 'integration' | 'artifacts'][platform])
  .filter((file) => platformExclusion(file, platform, process.env.GITHUB_ACTIONS === 'true') === undefined)
const ordinary = lane === 'source' ? files.filter((file) => !PROCESS_BOUND.includes(file)) : []
const vm = lane === 'source' ? files.filter((file) => PROCESS_BOUND.includes(file)) : files
const settings = {
  environment: 'node' as const,
  pool: 'forks' as const,
  setupFiles: ['./scripts/test-setup.ts'],
  testTimeout: lane === 'source' ? (platform === 'windows' && process.env.GITHUB_ACTIONS === 'true' ? 30_000 : 5_000) : 120_000,
  hookTimeout: lane === 'source' ? 30_000 : 60_000,
  retry: 0,
  maxWorkers: 4,
}
const common = { plugins: base.plugins ?? [], resolve: base.resolve ?? {}, ssr: base.ssr ?? {} }
export default defineConfig({
  ...common,
  test: {
    coverage: base.test?.coverage ?? {},
    projects: [
      ...ordinary.length === 0 ? [] : [{ ...common, test: { ...settings, name: 'selected-source', include: ordinary } }],
      ...vm.length === 0 ? [] : [{ ...common, test: { ...settings, name: 'selected-vm', include: vm, execArgv: ['--experimental-vm-modules'] } }],
    ],
  },
})
