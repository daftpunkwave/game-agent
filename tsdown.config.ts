/**
 * Responsibilities: Select the packages whose browser artifacts the Client pass builds.
 * Contracts: Workspace mode over every package that has its own `tsdown.config.ts`; that file replaces these
 * defaults and returns its configs through the preset in `packages/client/tsdown.client.ts`. The root defaults
 * build nothing, so a package without its own config is skipped.
 * Constraints: Run as `tsdown --config-loader native --env.GAME_AGENT_BUILD_FACE client` after
 * `tsc -b tsconfig.client.json`; the Host pass is `tsc -b` alone and never runs tsdown.
 */
import { globSync } from 'node:fs'
import { posix } from 'node:path'
import { defineConfig } from 'tsdown'

export default defineConfig(() => ({
  workspace: globSync('packages/*/*/tsdown.config.ts', { cwd: import.meta.dirname })
    .map(path => posix.dirname(path.replaceAll('\\', '/'))),
  entry: '',
}))
