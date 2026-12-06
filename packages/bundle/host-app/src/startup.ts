/**
 * The host profile's command-line provider: it parses the
 * `game-agent --profile host` flag family (`--host`, `--port`,
 * `--public-url`, `--trusted-host`, TLS) and its `--help` text, then provides
 * the immutable values as {@link HOST_STARTUP_SERVICE}. Ordinary rows inject
 * that service before reading it from lazy config. A browser bundle that layers
 * over this one builds the same command with {@link hostCommand}, adds its own
 * flags, and validates the shared ones with {@link resolveHostOptions}.
 * @module @game-agent/host-app/startup
 */

import { Command } from 'commander'
import type { Context } from '@game-agent/kernel'
import { parseCmdline } from '@game-agent/cmdline'
import { isWildcardHost, type TlsConfig } from '@game-agent/host-webserver'
import { parsePublicUrl } from './public-url.ts'

/** Stable Kernel plugin name. */
export const name = 'host-startup'

/** Services required before the flags can be resolved. */
export const inject = ['cmdlineArgs']

/** Service provided by this ordinary plugin and injected by flag-configured rows. */
export const HOST_STARTUP_SERVICE = 'hostStartup'

/** What the host rows read from {@link HOST_STARTUP_SERVICE}. */
export interface HostStartupValues {
  /** `--host`, absent when the invocation did not name one. */
  host?: string
  /** `--port`, absent when the invocation did not name one. */
  port?: number
  /** `--public-url`, absent when not specified: the advertised HTTP(S) root. */
  publicUrl?: string
  /** Explicit `--trusted-host` authorities, in argument order. */
  trustedHosts: string[]
  /** Server certificate chain and unencrypted private key supplied together. */
  tls?: TlsConfig
}

/** Plugin config. */
export interface Config {
  /** Profile name rendered in help (default `host`). */
  profile?: string
}

/** The host flag family, as commander parsed it. */
interface HostOptions {
  host?: string
  port?: string
  publicUrl?: string
  trustedHost?: string[]
  tlsCert?: string
  tlsKey?: string
}

/**
 * Build the host command: its flags and its description.
 * @param profile - profile name rendered in the command grammar.
 * @param description - one-line command description.
 * @returns a fresh program, so one process can parse more than once (tests).
 */
export function hostCommand(profile: string, description: string): Command {
  return new Command()
    .name(`game-agent --profile ${profile}`)
    .description(description)
    .helpOption('-h, --help', 'show this help')
    .option('--host <host>', 'bind address: one concrete IPv4 or IPv6 literal of a local interface; wildcard addresses are rejected')
    .option('--port <port>', 'listen port; pass 0 to let the OS pick a free one')
    .option('--public-url <url>', 'advertise this HTTP(S) root; browser clients may use a path prefix, while game-agent attach requires the root path; grants no trust')
    .option('--trusted-host <authority...>', 'extra authority the /api trust fence accepts (host or host:port; repeatable)')
    .option('--tls-cert <file>', 'PEM server certificate chain; requires --tls-key')
    .option('--tls-key <file>', 'unencrypted PEM private key; requires --tls-cert')
}

/**
 * Validate the shared host flags of a parsed program. Invalid flags, including
 * an unpaired TLS certificate or key, are usage errors reported through
 * `program.error`, which ends the invocation.
 * @param program - a program built by {@link hostCommand}, after parsing.
 * @returns the values the invocation named.
 */
export function resolveHostOptions(program: Command): HostStartupValues {
  const options = program.opts<HostOptions>()
  if (options.host !== undefined && isWildcardHost(options.host)) {
    program.error(`error: --host ${options.host} is an unspecified (wildcard) address, which is not supported: binding every interface would expose remote code execution to the network; bind one concrete IPv4 or IPv6 address instead`)
  }
  if (options.port !== undefined && !/^\d+$/.test(options.port)) {
    program.error(`error: --port must be a number, got ${JSON.stringify(options.port)}`)
  }
  let tls: TlsConfig | undefined
  if (options.tlsCert !== undefined && options.tlsKey !== undefined) {
    tls = { certFile: options.tlsCert, keyFile: options.tlsKey }
  } else if (options.tlsCert !== undefined || options.tlsKey !== undefined) {
    program.error('error: --tls-cert and --tls-key must be supplied together')
  }
  if (options.publicUrl !== undefined) {
    try {
      parsePublicUrl(options.publicUrl, '--public-url')
    } catch (error) {
      program.error(`error: ${(error as Error).message}`)
    }
  }
  return {
    ...options.host !== undefined && { host: options.host },
    ...options.port !== undefined && { port: Number(options.port) },
    ...options.publicUrl !== undefined && { publicUrl: options.publicUrl },
    ...tls !== undefined && { tls },
    trustedHosts: options.trustedHost ?? [],
  }
}

/**
 * Parse and provide the host invocation as an ordinary Kernel service. The
 * command's action publishes the flags this invocation named; rejection and
 * `--help` provide no service, so no listener binds.
 * @param ctx - plugin context carrying the command line.
 * @param config - profile name rendered in help.
 */
export function apply(ctx: Context, config: Config = {}): void {
  const profile = config.profile ?? 'host'
  const program = hostCommand(profile, 'Run a long-lived game-agent host that remote clients reach over HTTP and WebSocket with a launch token.')
    .addHelpText('after', `
Examples:
  game-agent --profile ${profile}                     serve on 127.0.0.1:3080
  game-agent --profile ${profile} --port 0            let the OS pick a free port
  game-agent --profile ${profile} --host 10.0.0.7     bind one local interface address
  game-agent --profile ${profile} --tls-cert ./server-chain.pem --tls-key ./server-key.pem
                                      serve HTTPS with an existing certificate and key

The host prints its access URL, which carries a launch token, and writes it to
$GAME_AGENT_HOME/attach/${profile}.url for clients on this machine.
`)
  program.action(() => {
    ctx.provide(HOST_STARTUP_SERVICE, resolveHostOptions(program))
  })
  parseCmdline(ctx, program)
}
