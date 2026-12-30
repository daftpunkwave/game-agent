#!/usr/bin/env node
/**
 * Responsibilities: Entry point of the `game-agent` command line: dispatch subcommands and map failures to exit codes, and hand invocations that start with a profile launcher flag to the launcher.
 * Contracts: Exit code 0 on success, 1 on validation failures reported by a command, 2 on usage or runtime errors. A launcher invocation's exit code and lifetime belong to the launcher and the profile it boots.
 * Constraints: Subcommands live in `commands/` and the launcher in `launcher.ts`; this file only routes.
 */
import { fileURLToPath } from 'node:url'
import { GameAgentError } from '@game-agent/error'
import { attachCommand } from './commands/attach.ts'
import { fleetCommand } from './commands/fleet.ts'
import { runCommand } from './commands/run.ts'
import { simServerCommand } from './commands/sim-server.ts'
import { simulateCommand } from './commands/simulate.ts'
import { traceCommand } from './commands/trace.ts'
import { treeCommand } from './commands/tree.ts'
import { processOutput, type Output } from './io.ts'

const HELP = `game-agent: run language-model agents as headless game clients

Usage:
  game-agent tree validate <file...>        Check behavior tree files
  game-agent tree outline <file...>         Print the node outline of trees
  game-agent simulate --tree <file> [--hours 8] [--step-minutes 1] [--seed 1]
                     [--category intent,decision] [--tag spending] [--trace out.jsonl] [--json]
                                            Run one agent against the simulated game on an accelerated clock
  game-agent trace replay|report --file <run.jsonl> --agent <id> [--json]
                                            Inspect one agent's timeline or evaluation metrics
  game-agent trace diff --file <baseline.jsonl> --against <candidate.jsonl> --agent <id> [--json]
                                            Show the first difference between two projected timelines
  game-agent fleet <command> --file <fleet.json> [options]
                                            Manage agents: list, create, release, pause, resume,
                                            takeover, handback, spending, publish, rollout
  game-agent fleet status --file <fleet.json> --agent <id> [--json]
                                            Check whether the local runtime applied this revision
  game-agent run --config <agent.json>      Run one agent against a game over MCP
  game-agent sim-server [--port 18090] [--rate 1] [--accounts <file>] [--data-dir <dir>] [--hidden-view]
                                            Serve the simulated game to agents over MCP on a loopback port
  game-agent attach [<url>] [--list | --session <id> | --last | --new] [--json]
                                            Attach to a running host (--profile host): follow a session,
                                            send messages, answer approvals; attach --help for details
  game-agent --profile <name> [--patch <file>...] [app-args...]
                                            Boot a profile under $GAME_AGENT_HOME/profiles, for example
                                            --profile headless "<task>"; --dump-config prints its tree
  game-agent help                           Show this help`

/** Flags that start a profile launcher invocation, alone or in their `--flag=value` form. */
const LAUNCHER_FLAGS = new Set([
  '--profile', '--from-default-profile', '--patch', '--dump-config', '--dump-default-config', '--dump-config-schema',
  '-V', '--version',
])

/** Whether `argv` is a profile launcher invocation rather than a game subcommand. */
export function isLauncherInvocation(argv: readonly string[]): boolean {
  const first = argv[0]
  return first !== undefined && LAUNCHER_FLAGS.has(first.split('=', 1)[0] ?? first)
}

/** Run the CLI with explicit arguments and output; returns the exit code. */
export async function main(argv: readonly string[], out: Output = processOutput): Promise<number> {
  const [command, ...rest] = argv
  try {
    switch (command) {
      case 'tree':
        return await treeCommand(rest, out)
      case 'simulate':
        return await simulateCommand(rest, out)
      case 'trace':
        return await traceCommand(rest, out)
      case 'fleet':
        return await fleetCommand(rest, out)
      case 'run':
        return await runCommand(rest, out)
      case 'sim-server':
        return await simServerCommand(rest, out)
      case 'attach':
        return await attachCommand(rest)
      case undefined:
      case 'help':
      case '--help':
      case '-h':
        out.line(HELP)
        return 0
      default:
        out.line(`unknown command "${command}"\n\n${HELP}`)
        return 2
    }
  } catch (error) {
    if (error instanceof GameAgentError) out.line(`error: ${error.message}`)
    else if (error instanceof TypeError && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS')) out.line(`error: ${error.message}`)
    else throw error
    return 2
  }
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const argv = process.argv.slice(2)
  if (isLauncherInvocation(argv)) {
    const { runLauncher } = await import('./launcher.ts')
    await runLauncher(argv)
  } else {
    process.exitCode = await main(argv)
  }
}
