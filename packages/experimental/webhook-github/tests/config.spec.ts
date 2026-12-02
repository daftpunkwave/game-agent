import { Context } from '@game-agent/kernel'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply, type Config } from '../src/index.ts'

const contexts: Context[] = []

afterEach(async () => {
  await Promise.allSettled(contexts.splice(0).map(ctx => ctx.fiber.dispose()))
})

/** Context with only the services direct apply reads. */
function rig(): { ctx: Context; register: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> } {
  const ctx = new Context()
  contexts.push(ctx)
  const remove = vi.fn()
  const register = vi.fn(() => remove)
  ctx.provide('webServer', { register } as never)
  ctx.provide('webhookRuntime', {} as never)
  ctx.provide('credentials', {} as never)
  return { ctx, register, remove }
}

const valid = {
  source: 'primary',
  path: '/github',
  secretEnv: 'GAME_AGENT_GITHUB_WEBHOOK_SECRET',
  maxBodyBytes: 1024,
} satisfies Config

describe('GitHub webhook plugin config', () => {
  it('registers one exact route and removes it with the plugin fiber', async () => {
    const test = rig()
    apply(test.ctx, valid)
    expect(test.register).toHaveBeenCalledWith(expect.objectContaining({ kind: 'exact', path: '/github' }))
    await test.ctx.fiber.dispose()
    expect(test.remove).toHaveBeenCalledOnce()
  })

  it.each([
    [{ ...valid, source: '' }, /source/],
    [{ ...valid, source: ' primary' }, /source/],
    [{ ...valid, path: 'github' }, /path/],
    [{ ...valid, path: '/' }, /path/],
    [{ ...valid, path: '/github/' }, /path/],
    [{ ...valid, path: '/github?q=1' }, /path/],
    [{ ...valid, path: '/github#x' }, /path/],
    [{ ...valid, secretEnv: 'not valid' }, /credential ref/],
  ] as const)('rejects invalid config %# before route registration', (config, message) => {
    const test = rig()
    expect(() => { apply(test.ctx, config) }).toThrow(message)
    expect(test.register).not.toHaveBeenCalled()
  })
})
