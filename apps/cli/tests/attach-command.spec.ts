/**
 * Responsibilities: Verify how `game-agent attach` reaches the attach client: the command it resolves from the client
 *   manifest, the source fallback in an unbuilt checkout, the arguments it passes, and the exit code it reports.
 * Contracts: The client package is resolved, never imported; a stand-in script plays the client so no host runs.
 * Constraints: Spawns `node` child processes on scripts under a temporary directory.
 */
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { attachCommand, resolveAttachLaunch } from '../src/commands/attach.ts'
import { main } from '../src/main.ts'

const dirs: string[] = []
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

/** A fake client package: a manifest with the given `bin`, optionally with the built file present. */
async function fakePackage(bin: Record<string, string> | undefined, builtFile?: string): Promise<{ dir: string; resolve: (specifier: string) => string }> {
  const dir = await mkdtemp(join(tmpdir(), 'game-agent-attach-cli-'))
  dirs.push(dir)
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: '@game-agent/client-attach', ...bin === undefined ? {} : { bin } }))
  if (builtFile !== undefined) {
    await mkdir(join(dir, 'lib'), { recursive: true })
    await writeFile(join(dir, builtFile), '')
  }
  const resolve = (specifier: string): string => specifier === '@game-agent/client-attach/package.json'
    ? pathToFileURL(join(dir, 'package.json')).href
    : `file:///loader/${specifier}`
  return { dir, resolve }
}

describe('resolveAttachLaunch', () => {
  it('runs the built command the client manifest declares', async () => {
    const { dir, resolve } = await fakePackage({ 'game-agent-attach': './lib/bin.js' }, 'lib/bin.js')
    expect(resolveAttachLaunch(resolve)).toEqual({ nodeArgs: [join(dir, 'lib', 'bin.js')] })
  })

  it('falls back to the source entry through tsx when the command is not built', async () => {
    const { dir, resolve } = await fakePackage({ 'game-agent-attach': './lib/bin.js' })
    expect(resolveAttachLaunch(resolve)).toEqual({
      nodeArgs: ['--conditions=@game-agent/source', '--import', 'file:///loader/tsx/esm', join(dir, 'src', 'bin.ts')],
    })
  })

  it('fails clearly when the manifest declares no attach command', async () => {
    const { resolve } = await fakePackage(undefined)
    expect(() => resolveAttachLaunch(resolve)).toThrow('@game-agent/client-attach declares no game-agent-attach command')
  })

  it('finds the real client package in this workspace', () => {
    const launch = resolveAttachLaunch()
    expect(launch.nodeArgs.at(-1)).toMatch(/client[\\/]attach[\\/](lib[\\/]bin\.js|src[\\/]bin\.ts)$/)
  })
})

describe('attachCommand', () => {
  it('passes the arguments through and reports the client exit code', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'game-agent-attach-cli-'))
    dirs.push(dir)
    const script = join(dir, 'client.mjs')
    const record = join(dir, 'argv.json')
    await writeFile(script, `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(record)}, JSON.stringify(process.argv.slice(2)))\nprocess.exit(4)\n`)
    const listenersBefore = process.listenerCount('SIGINT')
    expect(await attachCommand(['--session', 's-1', '--json'], { nodeArgs: [script] })).toBe(4)
    expect(JSON.parse(await readFile(record, 'utf8'))).toEqual(['--session', 's-1', '--json'])
    // The SIGINT guard is removed once the client exits.
    expect(process.listenerCount('SIGINT')).toBe(listenersBefore)
  })

  it('is routed from the CLI and listed in its help', async () => {
    const lines: string[] = []
    expect(await main(['help'], { line: (text: string) => { lines.push(text) } } as never)).toBe(0)
    expect(lines.join('\n')).toContain('game-agent attach [<url>]')
  })
})
