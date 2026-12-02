/**
 * Responsibilities: Stand in for `node:module` in the browser build of the Kernel loader.
 * Contracts: `createRequire` throws; `LoadHookContext` is a type-only peer of the vendored loader.
 * Constraints: Browser boot supplies the loader's module resolution before any plugin loads, so the stub is
 * unreachable; reaching it fails loud instead of misbehaving.
 */

/** Fail if browser boot reaches Node's module loader. */
export const createRequire = (): never => {
  throw new Error('node:module is not available in the browser')
}

/** Type-only peer for the vendored loader. */
export type LoadHookContext = never
