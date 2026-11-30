import { describe, expect, it } from 'vitest'
import { runNativeCommand } from '@game-agent/native-command'
import { trimLineEnds } from '../src/runner.ts'

const node = process.execPath

describe('runNativeCommand', () => {
  it('captures utf8 stdout and stderr on exit 0', async () => {
    const result = await runNativeCommand(
      node,
      ['-e', 'process.stdout.write("out✓"); process.stderr.write("err")'],
      new AbortController().signal, 'hidden',
    )
    expect(result).toEqual({ stdout: 'out✓', stderr: 'err' })
  })

  it('rejects a non-zero exit with code, stdout, and stderr attached', async () => {
    const failure = await runNativeCommand(
      node,
      ['-e', 'process.stdout.write("partial"); process.stderr.write("boom"); process.exit(3)'],
      new AbortController().signal, 'hidden',
    ).then(() => { throw new Error('unexpected resolve') }, (error: unknown) => error)
    expect(failure).toMatchObject({ code: 3, stdout: 'partial', stderr: 'boom' })
    expect((failure as Error).cause).toBeInstanceOf(Error)
  })

  it('rejects a missing executable with the spawn ENOENT code', async () => {
    const failure = await runNativeCommand(
      'game-agent-definitely-missing-command',
      [],
      new AbortController().signal, 'hidden',
    ).then(() => { throw new Error('unexpected resolve') }, (error: unknown) => error)
    expect(failure).toMatchObject({ code: 'ENOENT' })
  })

  it('terminates the child when the signal aborts', async () => {
    const abort = new AbortController()
    const pending = runNativeCommand(node, ['-e', 'setTimeout(() => {}, 60_000)'], abort.signal, 'hidden')
    abort.abort()
    const failure = await pending.then(() => { throw new Error('unexpected resolve') }, (error: unknown) => error)
    expect(failure).toBeInstanceOf(Error)
    expect((failure as { code?: unknown }).code).toBe('ABORT_ERR')
  })
})

describe('trimLineEnds', () => {
  it('drops only the trailing CR and LF characters', () => {
    expect(trimLineEnds('C://Users//a b\r\n')).toBe('C://Users//a b')
    expect(trimLineEnds('value\n\n\r\n')).toBe('value')
    expect(trimLineEnds('\n\nvalue')).toBe('\n\nvalue')
    expect(trimLineEnds('value \t')).toBe('value \t')
    expect(trimLineEnds('\r\n')).toBe('')
    expect(trimLineEnds('')).toBe('')
  })

  it('stays linear on a long run of line breaks before other output', () => {
    const output = '\n'.repeat(200_000) + 'x'
    const started = performance.now()
    expect(trimLineEnds(output)).toBe(output)
    // An anchored /[\r\n]+$/ needs tens of seconds on this input; the scan is a single pass.
    expect(performance.now() - started).toBeLessThan(1_000)
  })
})
