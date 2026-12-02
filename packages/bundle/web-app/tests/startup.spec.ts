/**
 * The web command-line provider: one parse of `game-agent --profile web` provides both the host values the
 * host-app rows read and the web values, including `--no-open`.
 */
import { Context } from '@game-agent/kernel'
import { internals, provideCmdline } from '@game-agent/cmdline'
import { HOST_STARTUP_SERVICE } from '@game-agent/host-app/startup'
import { afterEach, describe, expect, it, onTestFinished } from 'vitest'
import { apply, WEB_STARTUP_SERVICE } from '../src/startup.ts'

afterEach(() => {
  internals.stdout = process.stdout
  internals.stderr = process.stderr
})

/** Parse one invocation and capture its output and exit codes. */
function parse(args: string[]): { ctx: Context; out: () => string; exits: number[] } {
  let out = ''
  const exits: number[] = []
  const capture = { write: (chunk: string) => { out += chunk; return true } }
  internals.stdout = capture
  internals.stderr = capture
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  provideCmdline(ctx, { args, exit: code => void exits.push(code) })
  apply(ctx)
  return { ctx, out: () => out, exits }
}

describe('web command-line provider', () => {
  it('provides the host values and the browser handoff from one parse', () => {
    const { ctx, exits } = parse(['--port', '0', '--public-url', 'https://host.example/ui'])
    const host = { port: 0, publicUrl: 'https://host.example/ui', trustedHosts: [] }
    expect(ctx.get(HOST_STARTUP_SERVICE)).toEqual(host)
    expect(ctx.get(WEB_STARTUP_SERVICE)).toEqual({ ...host, openBrowser: true })
    expect(exits).toEqual([])
  })

  it('turns the browser handoff off with --no-open', () => {
    const { ctx } = parse(['--no-open'])
    expect(ctx.get(WEB_STARTUP_SERVICE)).toEqual({ trustedHosts: [], openBrowser: false })
  })

  it('prints its own help, names the web access file, and provides nothing', () => {
    const { ctx, out, exits } = parse(['--help'])
    expect(out()).toContain('game-agent --profile web')
    expect(out()).toContain('--no-open')
    expect(out()).toContain('$GAME_AGENT_HOME/attach/web.url')
    expect(ctx.get(HOST_STARTUP_SERVICE)).toBeUndefined()
    expect(ctx.get(WEB_STARTUP_SERVICE)).toBeUndefined()
    expect(exits).toEqual([0])
  })

  it('rejects a non-numeric port before providing anything', () => {
    const { ctx, out, exits } = parse(['--port', 'abc'])
    expect(out()).toContain('--port must be a number')
    expect(ctx.get(WEB_STARTUP_SERVICE)).toBeUndefined()
    expect(exits).toEqual([1])
  })
})
