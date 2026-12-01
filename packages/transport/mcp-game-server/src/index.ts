/**
 * Responsibilities: Public entry of the MCP game server binding: the `GameService` port and the handler that serves it to one authenticated account per request.
 * Contracts: Games implement `GameService`; HTTP hosts authenticate the request, pick the account, and call `McpGameHandler.handle`.
 * Constraints: The MCP server SDK stays inside this package.
 */
export * from './game-service.ts'
export * from './handler.ts'
