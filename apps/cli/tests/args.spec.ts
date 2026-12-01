/**
 * Responsibilities: Verify the profile launcher's argument parser: profile boots, overlays, config dumps, the boundary where app arguments begin, and usage errors.
 * Contracts: Successful parses are compared as whole invocations; help, version, and errors are observed through a mocked `process.exit`.
 * Constraints: Commander output is muted; nothing boots a profile.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseGameAgentArgs } from '../src/args.ts'

const parse = (argv: string[]) => parseGameAgentArgs(argv, '1.2.3')

/** Capture the process exit code while muting Commander's output. */
function exitCode(argv: string[]): number {
  const exit = vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('exit') })
  vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  vi.spyOn(process.stderr, 'write').mockReturnValue(true)
  try {
    parse(argv)
    throw new Error(`expected ${JSON.stringify(argv)} to exit`)
  } catch {
    return exit.mock.calls.at(-1)?.[0] as number
  } finally {
    vi.restoreAllMocks()
  }
}

afterEach(() => { vi.restoreAllMocks() })

describe('parseGameAgentArgs', () => {
  it('routes profile boots, handing the rest to the app', () => {
    expect(parse(['--profile', 'headless'])).toEqual({ mode: 'profile', profile: 'headless', patches: [], args: [] })
    expect(parse(['--profile', 'headless', '--patch', 'a.yml', '--patch', 'b.yml']))
      .toEqual({ mode: 'profile', profile: 'headless', patches: ['a.yml', 'b.yml'], args: [] })
    expect(parse(['--profile', 'rescue', '--from-default-profile', 'headless']))
      .toEqual({ mode: 'profile', profile: 'rescue', fromDefaultProfile: 'headless', patches: [], args: [] })
    expect(parse(['--profile=headless', '--patch=a.yml']))
      .toEqual({ mode: 'profile', profile: 'headless', patches: ['a.yml'], args: [] })
    expect(parse(['--patch', 'a.yml', '--profile', 'headless']))
      .toEqual({ mode: 'profile', profile: 'headless', patches: ['a.yml'], args: [] })
  })

  it('ends the launcher flags at the first token it does not own', () => {
    // App flags, including its -h, and positionals reach the app verbatim.
    expect(parse(['--profile', 'headless', '--json', 'run the tests']))
      .toEqual({ mode: 'profile', profile: 'headless', patches: [], args: ['--json', 'run the tests'] })
    expect(parse(['--profile', 'headless', '-h']))
      .toEqual({ mode: 'profile', profile: 'headless', patches: [], args: ['-h'] })
    expect(parse(['--profile', 'headless', 'run', 'the', 'tests']))
      .toEqual({ mode: 'profile', profile: 'headless', patches: [], args: ['run', 'the', 'tests'] })
    // Launcher flags placed after that boundary belong to the app too.
    expect(parse(['--profile', 'headless', '--patch', 'a.yml', '--session-id', 'b', '--patch', 'late.yml']))
      .toEqual({ mode: 'profile', profile: 'headless', patches: ['a.yml'], args: ['--session-id', 'b', '--patch', 'late.yml'] })
    expect(parse(['--profile', 'rescue', '--json', 'task', '--from-default-profile', 'headless']))
      .toEqual({
        mode: 'profile',
        profile: 'rescue',
        patches: [],
        args: ['--json', 'task', '--from-default-profile', 'headless'],
      })
    expect(parse(['--profile', 'headless', 'task', '--profile', 'other']))
      .toMatchObject({ profile: 'headless', args: ['task', '--profile', 'other'] })
    expect(parse(['--profile', 'headless', '--', '--help']))
      .toMatchObject({ profile: 'headless', args: ['--help'] })
  })

  it.each([
    ['--profile', 'headless', '--profile', 'other'],
    ['--profile=headless', '--profile=headless'],
  ])('rejects repeated profile selection %j', (...argv: string[]) => {
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
    expect(exitCode(argv)).toBe(1)
    expect(stderr.mock.calls.map(([chunk]) => String(chunk)).join('')).toContain('select a profile only once')
  })

  it('routes config dumps', () => {
    expect(parse(['--profile', 'headless', '--dump-config']))
      .toEqual({ mode: 'dump-config', profile: 'headless', defaultOnly: false, patches: [] })
    expect(parse(['--profile', 'headless', '--dump-default-config']))
      .toEqual({ mode: 'dump-config', profile: 'headless', defaultOnly: true, patches: [] })
    expect(parse(['--profile', 'rescue', '--from-default-profile', 'headless', '--dump-config']))
      .toEqual({
        mode: 'dump-config',
        profile: 'rescue',
        fromDefaultProfile: 'headless',
        defaultOnly: false,
        patches: [],
      })
    expect(parse(['--profile', 'headless', '--dump-config', '--patch', 'x.yml']))
      .toEqual({ mode: 'dump-config', profile: 'headless', defaultOnly: false, patches: ['x.yml'] })
  })

  it('routes schema dumps with ordered overlays and explicit initialization', () => {
    expect(parse(['--profile', 'headless', '--dump-config-schema']))
      .toEqual({ mode: 'dump-config-schema', profile: 'headless', patches: [] })
    expect(parse(['--profile', 'rescue', '--from-default-profile', 'headless', '--patch', 'first.yml', '--dump-config-schema', '--patch', 'second.json']))
      .toEqual({
        mode: 'dump-config-schema',
        profile: 'rescue',
        fromDefaultProfile: 'headless',
        patches: ['first.yml', 'second.json'],
      })
    expect(parse(['--profile', 'headless', '--json', '--dump-config-schema']))
      .toMatchObject({ mode: 'profile', args: ['--json', '--dump-config-schema'] })
  })

  it.each([
    ['--dump-config', '--dump-default-config'],
    ['--dump-config', '--dump-config-schema'],
    ['--dump-default-config', '--dump-config-schema'],
    ['--dump-config', '--dump-default-config', '--dump-config-schema'],
  ])('rejects competing dump flags %j', (...flags: string[]) => {
    expect(exitCode(['--profile', 'headless', ...flags])).toBe(1)
    expect(exitCode([...flags.toReversed(), '--profile', 'headless'])).toBe(1)
  })

  it.each([
    ['--dump-config-schema'],
    ['--profile', 'headless', '--dump-config-schema', 'task'],
    ['--profile', 'headless', '--dump-config-schema', '--json'],
    ['--profile', 'headless', '--dump-config-schema', '--help'],
    ['--profile', 'headless', '--dump-config-schema', '--', '--patch', 'late.yml'],
    ['--profile', 'headless', '--dump-config-schema', '--patch='],
    ['--profile', 'rescue', '--dump-config-schema', '--from-default-profile='],
  ])('rejects invalid schema dump inputs %j', (...argv: string[]) => {
    expect(exitCode(argv)).toBe(1)
  })

  it('rejects missing profile, unknown launcher flags, and contradictory inputs', () => {
    expect(exitCode([])).toBe(1)
    expect(exitCode(['--config', 'c.yml'])).toBe(1)
    expect(exitCode(['--profile', ''])).toBe(1)
    expect(exitCode(['--profile'])).toBe(1)
    expect(exitCode(['--profile', 'x', '--from-default-profile='])).toBe(1)
    expect(exitCode(['--profile', 'x', '--from-default-profile'])).toBe(1)
    expect(exitCode(['--profile', 'x', '--patch='])).toBe(1)
    expect(exitCode(['--dump-config'])).toBe(1)
    expect(exitCode(['--patch', 'a.yml', 'task'])).toBe(1)
    expect(exitCode(['--profile', 'x', '--dump-config', '--dump-default-config'])).toBe(1)
    expect(exitCode(['--profile', 'x', '--dump-default-config', '--patch', 'p.yml'])).toBe(1)
    // A dump never runs app command-line providers, so it cannot show what
    // those flags would decide; printing a tree that differs from the same
    // invocation's boot would mislead.
    expect(exitCode(['--profile', 'x', '--dump-config', 'task'])).toBe(1)
    expect(exitCode(['--profile', 'headless', '--dump-config', '-h'])).toBe(1)
  })

  it('keeps its own help and version for an invocation with no app to hand them to', () => {
    const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    expect(exitCode(['--help'])).toBe(0)
    expect(stdout.mock.calls.map(([chunk]) => String(chunk)).join('')).not.toContain('help [command]')
    expect(exitCode(['-h'])).toBe(0)
    expect(exitCode(['--version'])).toBe(0)
    expect(exitCode(['-V'])).toBe(0)
    expect(parse(['--profile', 'headless', 'task', '--version'])).toMatchObject({ args: ['task', '--version'] })
  })
})
