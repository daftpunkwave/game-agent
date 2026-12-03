/**
 * Responsibilities: `game-agent sim-server`: run the simulated game server on a loopback port until interrupted, and print each account's MCP endpoint.
 * Contracts: The service credential comes from `GAME_AGENT_SIM_SERVICE_KEY` and the optional control credential from `GAME_AGENT_SIM_CONTROL_KEY`; both must be at least 16 characters. Printed endpoints never contain a credential. `--data-dir` keeps account data in files; without it, data lives in memory.
 * Constraints: Credentials are read from the environment only, never from arguments, so they do not appear in process listings or shell history. Stops cleanly on SIGINT or SIGTERM.
 */
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { systemClock, systemRng } from '@game-agent/ports'
import { FileAccountDataStore } from '@game-agent/simulated-game'
import { loadAccountDirectory, startSimulatedGameServer } from '@game-agent/simulated-game-server'
import { CliError, numberOption, type Output } from '../io.ts'

/** Environment variable supplying the service credential for MCP endpoints and `/service/*` routes. */
export const SERVICE_KEY_ENV = 'GAME_AGENT_SIM_SERVICE_KEY'
/** Optional environment variable supplying the control credential for `/control/clock`. */
export const CONTROL_KEY_ENV = 'GAME_AGENT_SIM_CONTROL_KEY'

/** Run the `sim-server` command until interrupted. */
export async function simServerCommand(argv: readonly string[], out: Output): Promise<number> {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      port: { type: 'string' },
      rate: { type: 'string' },
      accounts: { type: 'string' },
      'data-dir': { type: 'string' },
      'hidden-view': { type: 'boolean' },
    },
  })
  const serviceCredential = process.env[SERVICE_KEY_ENV]
  if (serviceCredential === undefined || serviceCredential === '') throw new CliError(`environment variable ${SERVICE_KEY_ENV} is not set`)
  const controlCredential = process.env[CONTROL_KEY_ENV]
  const port = numberOption(values.port, 'port', 18090)
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new CliError('--port must be an integer from 0 to 65535')

  const server = await startSimulatedGameServer({
    serviceCredential,
    ...(controlCredential === undefined || controlCredential === '' ? {} : { controlCredential }),
    port,
    baseClock: systemClock,
    rng: systemRng,
    rate: numberOption(values.rate, 'rate', 1),
    ...(values.accounts === undefined ? {} : { accounts: await loadAccountDirectory(resolve(values.accounts)) }),
    ...(values['data-dir'] === undefined ? {} : { accountData: new FileAccountDataStore(resolve(values['data-dir']), systemClock) }),
    exposeHiddenView: values['hidden-view'] === true,
    onError: (error) => out.line(`sim-server error: ${error.message}`),
  })
  out.line(`simulated game server listening on ${server.url}`)
  for (const accountId of server.world.accountIds()) out.line(`  ${accountId}: ${server.accountUrl(accountId)}`)
  out.line(`agents authenticate with ${SERVICE_KEY_ENV} as "Authorization: Bearer <key>" or "?key=<key>"; press Ctrl+C to stop`)

  await new Promise<void>((resolveStop) => {
    process.once('SIGINT', () => resolveStop())
    process.once('SIGTERM', () => resolveStop())
  })
  await server.close()
  return 0
}
