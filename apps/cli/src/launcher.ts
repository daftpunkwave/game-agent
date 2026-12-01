/**
 * Responsibilities: Run one profile launcher invocation: boot a profile, or print its composed tree or config schema.
 * Contracts: `runLauncher` parses `argv` with `parseGameAgentArgs`; a profile boot leaves process lifetime to the booted plugins, and a startup failure is reported with a saved diagnostics file and exit code 1.
 * Constraints: Modules for each mode load on demand, so the game subcommands never load the profile runtime.
 */

import { getGameAgentRuntimeVersion, loadLayeredEnv, StartupError } from '@game-agent/app-boot'
import { resolveGameAgentHome } from '@game-agent/home-paths'
import { parseGameAgentArgs } from './args.ts'
import { reportStartupFailure } from './startup-diagnostics.ts'

/**
 * Run the profile launcher.
 * @param argv - arguments after the Node binary and script, starting with a launcher flag.
 * @returns a promise that settles when the selected mode has booted or printed its output.
 */
export async function runLauncher(argv: readonly string[]): Promise<void> {
  const version = getGameAgentRuntimeVersion()
  const invocation = parseGameAgentArgs(argv, version)

  switch (invocation.mode) {
    case 'profile': {
      const { runProfile } = await import('./profile-boot.ts')
      try {
        await runProfile({
          environment: loadLayeredEnv('game-agent'),
          profile: invocation.profile,
          fromDefaultProfile: invocation.fromDefaultProfile,
          patchFiles: invocation.patches,
          args: invocation.args,
        })
      } catch (error) {
        if (!(error instanceof StartupError)) throw error
        await reportStartupFailure(error, { home: resolveGameAgentHome(), version, profile: invocation.profile })
        process.exit(1)
      }
      break
    }
    case 'dump-config': {
      const { runDumpConfig } = await import('./dump-config.ts')
      runDumpConfig(
        invocation.profile,
        invocation.defaultOnly,
        invocation.patches,
        invocation.fromDefaultProfile,
      )
      break
    }
    case 'dump-config-schema': {
      const { runDumpConfigSchema } = await import('./dump-config-schema.ts')
      await runDumpConfigSchema(invocation.profile, invocation.patches, invocation.fromDefaultProfile)
      break
    }
    default:
      invocation satisfies never
      throw new Error(`game-agent: unhandled invocation mode ${JSON.stringify(invocation)}`)
  }
}
