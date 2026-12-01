/**
 * Responsibilities: Generate the Typert artifacts of every contributing workspace package before the packages are
 * compiled: `lib/typert.host.{js,d.ts}` (reflection and schemas the typert loader registers) and, for packages with
 * Remote methods, `lib/typert.remote-client.{js,d.ts,d.ts.map}` (the client binding of those methods).
 * Contracts: A contributor is a package whose `exports` declare `./typert` (and `./remote` when it has Remote methods)
 * as `{ types: ./lib/typert.<face>.d.ts, default: ./lib/typert.<face>.js }` and whose public entries reach a kernel
 * service, event, or tagged Typert root. Packages are read from source through the project references of the Host
 * aggregate `tsconfig.host.json`; an import that would need compiled output fails the pass. Prints one summary line and exits with
 * code 0 when every artifact was written, 1 when generation or writing failed, and 2 for unexpected arguments.
 * Constraints: Run from the repository root with
 * `node --conditions=@game-agent/source --import tsx/esm scripts/generate-typert.ts`: the generator source uses
 * TypeScript syntax that Node.js type stripping does not accept, and it runs before `tsc -b`, so the workspace
 * packages it imports must load from `src` through the source export condition. TypeScript diagnostics belong to the
 * compiler and are not repeated here. Packages are private and never packed, so `files` lists are not required.
 */
import { performance } from 'node:perf_hooks'
import { writeWorkspaceArtifacts } from '../packages/typert/generator/src/artifact-files.ts'
import { WorkspaceTypertGenerator } from '../packages/typert/generator/src/workspace.ts'
import type { WorkspaceEmitResult } from '../packages/typert/generator/src/workspace.ts'

/** The host face only: no package publishes client reflection. */
const FACES = ['host'] as const

const GENERATION_OPTIONS = {
  hostConfig: 'tsconfig.host.json',
  checkDiagnostics: false,
  rejectBuildOutputs: true,
  checkPackageFiles: false,
} as const

/**
 * Generate and write the artifacts of every contributor in the workspace at `root`.
 * @param root - repository root holding `tsconfig.json` and `packages/`.
 * @returns the artifacts written, in write order.
 * @throws The generator's analysis or emission error, or the file-system error of a failed write. A failed write
 * leaves earlier packages with new files and later ones with their previous files.
 */
export function generateWorkspaceTypert(root: string): readonly WorkspaceEmitResult[] {
  const artifacts = new WorkspaceTypertGenerator(root, GENERATION_OPTIONS).generateContributors(FACES)
  writeWorkspaceArtifacts(root, artifacts)
  return artifacts
}

/**
 * Run the command line.
 * @param args - arguments after the script path; the command accepts none.
 * @param root - repository root.
 * @returns the process exit status.
 */
export function main(args: readonly string[], root: string): number {
  if (args.length > 0) {
    console.error(`generate-typert: expected no arguments, got ${JSON.stringify(args)}`)
    return 2
  }
  const started = performance.now()
  let artifacts: readonly WorkspaceEmitResult[]
  try {
    artifacts = generateWorkspaceTypert(root)
  } catch (error) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    console.error(`generate-typert: generation failed; fix the source or package.json named below and rerun pnpm build\n  ${detail}`)
    return 1
  }
  const seconds = ((performance.now() - started) / 1000).toFixed(1)
  const remotes = artifacts.filter((artifact) => artifact.remote !== undefined).length
  console.info(`generate-typert: wrote Typert artifacts for ${String(artifacts.length)} package(s), ${String(remotes)} with Remote methods, in ${seconds}s`)
  return 0
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), process.cwd())
