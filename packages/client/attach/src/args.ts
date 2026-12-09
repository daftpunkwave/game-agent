/**
 * Responsibilities: Parse the command line of the attach client.
 * Contracts: `parseAttachArgs(argv)` returns the options or `{ help: true }`; a usage error throws `AttachError`
 *   with exit code 2. Session choice is at most one of `--session <id>`, `--last`, and `--new`; `--list` excludes all
 *   three. `--no-answer` connects as an observer. The URL is the first positional argument.
 * Constraints: No third-party parser: the grammar is small and the client has no runtime dependency beyond the
 *   connection packages.
 */
import { AttachError } from './errors.ts'

/** Parsed command line. */
export interface AttachArgs {
  readonly help: false
  /** The access URL given on the command line. */
  readonly url?: string
  readonly list: boolean
  readonly session?: string
  readonly last: boolean
  readonly create: boolean
  readonly json: boolean
  readonly answer: boolean
  readonly exitOnIdle: boolean
  /** Profile whose access file is read when no URL is given. */
  readonly profile: string
  /** Seconds the client keeps reconnecting before it gives up. */
  readonly reconnectTimeoutSeconds: number
}

export const ATTACH_USAGE = `usage: game-agent attach [<url>] [options]

Attach to a running host (game-agent --profile host): follow one session,
send it messages, and answer its approvals and questions.

The host's access URL comes from <url>, then GAME_AGENT_ATTACH_URL, then the
access file the host writes ($GAME_AGENT_HOME/attach/<profile>.url).
game-agent attach requires the host root path; path prefixes are unsupported.

options:
  --list                   list the sessions on the host and exit
  --session <id>           follow this session
  --last                   follow the newest nonblank session with an available agent and current format
  --new                    create a session and follow it
  --json                   print one JSON event per line (the --profile headless --json vocabulary)
  --no-answer              observe only; leave approvals and questions to other clients
  --exit-on-idle           exit once a turn ends with nothing pending (for scripts)
  --profile <name>         access file to read (default: host)
  --reconnect-timeout <s>  bound connection/state waits and queued-input detach grace (default: 60)
  -h, --help               show this help

input lines:
  <text>             send a message (queued while the session is busy)
  /steer <text>      steer the current turn
  /cancel            cancel the current turn
  y <ref> | n <ref>  approve or reject an approval (y/n alone answers the oldest)
  a <ref> <answer>   answer a question: option numbers or text, ';' between parts
  /pending           list pending approvals and questions
  /detach            disconnect; the host and session keep running
  unmatched y/n/a lines are sent as messages

exit codes: 0 done, 1 waited-for turn did not complete with --exit-on-idle or unexpected failure, 2 usage,
3 host unreachable or token rejected,
4 session not found, 5 disconnected longer than --reconnect-timeout
`

/**
 * Parse the arguments after `attach`.
 * @param argv - command-line arguments.
 * @returns the parsed options, or `{ help: true }`.
 * @throws {AttachError} with exit code 2 on a usage error.
 */
export function parseAttachArgs(argv: readonly string[]): AttachArgs | { readonly help: true } {
  let url: string | undefined
  let session: string | undefined
  let profile = 'host'
  let reconnectTimeoutSeconds = 60
  const flags = { list: false, last: false, create: false, json: false, answer: true, exitOnIdle: false }
  const value = (index: number, name: string): string => {
    const next = argv[index + 1]
    if (next === undefined || next.startsWith('-')) throw new AttachError(`${name} needs a value`, 2)
    return next
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] as string
    switch (arg) {
      case '-h':
      case '--help': return { help: true }
      case '--list': flags.list = true; break
      case '--last': flags.last = true; break
      case '--new': flags.create = true; break
      case '--json': flags.json = true; break
      case '--no-answer': flags.answer = false; break
      case '--exit-on-idle': flags.exitOnIdle = true; break
      case '--session': session = value(index, arg); index += 1; break
      case '--profile': profile = value(index, arg); index += 1; break
      case '--reconnect-timeout': {
        const seconds = Number(value(index, arg))
        if (!Number.isFinite(seconds) || seconds <= 0) throw new AttachError('--reconnect-timeout takes a positive number of seconds', 2)
        reconnectTimeoutSeconds = seconds
        index += 1
        break
      }
      default:
        if (arg.startsWith('-')) throw new AttachError(`unknown option ${arg}`, 2)
        if (url !== undefined) throw new AttachError(`unexpected argument ${arg}`, 2)
        url = arg
    }
  }
  const choices = [session !== undefined, flags.last, flags.create].filter(Boolean).length
  if (choices > 1) throw new AttachError('use at most one of --session, --last, and --new', 2)
  if (flags.list && choices > 0) throw new AttachError('--list does not follow a session', 2)
  if (!/^[A-Za-z0-9._-]+$/.test(profile)) throw new AttachError('--profile takes a profile name', 2)
  return {
    help: false,
    ...url === undefined ? {} : { url },
    ...session === undefined ? {} : { session },
    profile,
    reconnectTimeoutSeconds,
    ...flags,
  }
}
