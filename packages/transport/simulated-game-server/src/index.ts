/**
 * Responsibilities: Public entry of the simulated game server: start a loopback HTTP server that serves the simulated game to agents over MCP, with an account data API and clock control.
 * Contracts: `startSimulatedGameServer` returns the running server; `loadAccountDirectory` reads a replacement account directory from JSON.
 * Constraints: Testing and development infrastructure; it listens on loopback only and is not a production game server.
 */
export * from './accounts-file.ts'
export * from './credentials.ts'
export * from './game-service.ts'
export * from './routes.ts'
export * from './server.ts'
