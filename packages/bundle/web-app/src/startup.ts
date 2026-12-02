/**
 * @game-agent/web-app/startup — the `web-startup` plugin: it parses the
 * `game-agent --profile web` command line with the host bundle's command and
 * validation plus `--no-open`, and provides both `hostStartup` (read by the
 * listener, trust-fence, and access-file rows of `@game-agent/host-app`) and
 * `webStartup` (read by the browser rows). The web patch disables the host
 * bundle's own `host-startup` row, so one command line is parsed once.
 * @module @game-agent/web-app/startup
 */
import type { Context } from '@game-agent/kernel'
import { parseCmdline } from '@game-agent/cmdline'
import { HOST_STARTUP_SERVICE, hostCommand, resolveHostOptions, type HostStartupValues } from '@game-agent/host-app/startup'

/** Stable Kernel plugin name. */
export const name = 'web-startup'

/** Services required before the command line can be parsed. */
export const inject = ['cmdlineArgs']

/** Service name of the resolved browser startup values. */
export const WEB_STARTUP_SERVICE = 'webStartup'

/** Startup values of the web profile: the host values plus the browser handoff. */
export interface WebStartupValues extends HostStartupValues {
  /** Open the default browser once the access URL is published; `--no-open` turns it off. */
  readonly openBrowser: boolean
}

declare module '@game-agent/kernel' {
  interface Context {
    /** Resolved command-line values of `game-agent --profile web`. */
    webStartup: WebStartupValues
  }
}

/** Plugin config. */
export interface Config {
  /** Profile name shown in help and used for the access file; defaults to `web`. */
  profile?: string
}

/**
 * Parse the command line and provide `hostStartup` and `webStartup`; `--help` and rejected flags exit before any
 * service is provided, so no port is bound.
 * @param ctx - plugin context carrying `cmdlineArgs`.
 * @param config - validated {@link Config}.
 */
export function apply(ctx: Context, config: Config = {}): void {
  const profile = config.profile ?? 'web'
  const program = hostCommand(profile, 'Serve the game-agent browser UI over a long-lived host.')
    .option('--no-open', 'do not open the browser UI in the default browser')
    .addHelpText('after', `
Examples:
  game-agent --profile ${profile}                     serve on 127.0.0.1:3080 and open the browser UI
  game-agent --profile ${profile} --no-open           serve without opening a browser
  game-agent --profile ${profile} --port 0            let the OS pick a free port
  game-agent --profile ${profile} --host 10.0.0.7     bind one local interface address

The host prints its access URL, which carries a launch token, and writes it to
$GAME_AGENT_HOME/attach/${profile}.url for clients on this machine.
`)
  program.action(() => {
    const host = resolveHostOptions(program)
    const { open } = program.opts<{ open: boolean }>()
    ctx.provide(HOST_STARTUP_SERVICE, host)
    ctx.provide(WEB_STARTUP_SERVICE, { ...host, openBrowser: open } satisfies WebStartupValues)
  })
  parseCmdline(ctx, program)
}
