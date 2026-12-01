/**
 * Responsibilities: Declare the build-time values that the browser bundler replaces before Client code reaches a
 * browser, so Client-face programs type-check without Node.js ambient types.
 * Contracts: `process.env.NODE_ENV` and every `process.env.GAME_AGENT_CLIENT_*` value are strings or undefined.
 * Constraints: Loaded only by the Client face through `tsconfig.base.client.json`; Host code keeps `@types/node`.
 */
declare const process: {
  readonly env: {
    readonly NODE_ENV?: string
    readonly [name: `GAME_AGENT_CLIENT_${string}`]: string | undefined
  }
}
