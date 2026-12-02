/**
 * Responsibilities: Turn the public `GAME_AGENT_CLIENT_*` build values into bundler substitutions for browser
 * artifacts, so Client code can read the product title, version, and commit at build time.
 * Contracts: `clientBuildEnvironmentDefines(env)` returns one `process.env.<NAME>` substitution per defined
 * `GAME_AGENT_CLIENT_*` variable, plus `process.env` as an empty object, so an unset variable reads as `undefined`
 * without a browser `process` global. Keys are sorted, so equal inputs produce equal artifacts.
 * Constraints: Every `GAME_AGENT_CLIENT_*` value is public: it is embedded verbatim in files served to browsers.
 * Pure function; it reads only the environment it is given.
 */

import { compareCodeUnits } from '../packages/kernel/kit/src/order.ts'

/** Prefix reserved for build-time values that may be embedded in browser artifacts. */
const CLIENT_BUILD_ENV_PREFIX = 'GAME_AGENT_CLIENT_'

/**
 * Create bundler substitutions for public client build environment variables.
 *
 * The empty `process.env` fallback makes an unset static property read
 * evaluate to `undefined` without providing a browser `process` global.
 * Exact substitutions remain longer matches than that fallback. Dynamic
 * property reads and enumeration deliberately observe the empty object.
 *
 * @param environment - environment inherited by the build process.
 * @returns deterministic Vite/tsdown `define` expressions.
 */
export function clientBuildEnvironmentDefines(environment: NodeJS.ProcessEnv): Record<string, string> {
  const defines: Record<string, string> = { 'process.env': '{}' }
  const names = Object.keys(environment).filter(name => name.startsWith(CLIENT_BUILD_ENV_PREFIX)).sort(compareCodeUnits)
  for (const name of names) {
    const value = environment[name]
    if (value !== undefined) defines[`process.env.${name}`] = JSON.stringify(value)
  }
  return defines
}
