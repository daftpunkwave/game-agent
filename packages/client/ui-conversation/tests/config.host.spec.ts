import SessionStore from '@game-agent/session'
import SessionProjectionRegistry from '@game-agent/session-projection'
import { Context } from '@game-agent/kernel'
import { describe, expect, it, onTestFinished } from 'vitest'
import * as HostPlugin from '../src/index.ts'
import { liveConfig, omitsGeneratedPage } from '../../../settings/settings/tests/live-config.ts'
import { plainConfig } from '../../../settings/settings/src/schema.ts'
import {
  DEFAULT_BUSY_ENTER_BEHAVIOR,
} from '@game-agent/client-ui-conversation'


describe('ui-conversation host', () => {
  it('defaults start pages off and accepts only an explicit boolean opt-in', () => {
    expect(plainConfig(HostPlugin.Config({}))).toMatchObject({ showStartPages: false })
    expect(plainConfig(HostPlugin.Config({ showStartPages: true }))).toMatchObject({ showStartPages: true })
    const invalid: unknown = { showStartPages: 'true' }
    expect(() => HostPlugin.Config(invalid as Parameters<typeof HostPlugin.Config>[0])).toThrow()
  })

  it('registers, validates, and disposes the durable busy-Enter preference', async () => {
    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjectionRegistry)
    const configuration = await liveConfig(ctx, HostPlugin)
    const { fiber } = configuration
    expect(plainConfig(configuration.fiber.effectiveConfig)).toEqual({
      busyEnter: DEFAULT_BUSY_ENTER_BEHAVIOR, maxConcurrentFileUploads: 2, showStartPages: false,
    })
    await configuration.update({ busyEnter: 'steer' })
    expect(plainConfig(configuration.fiber.effectiveConfig)).toEqual({ busyEnter: 'steer', maxConcurrentFileUploads: 2, showStartPages: false })
    await expect(configuration.update({ busyEnter: 'invalid' })).rejects.toThrow()
    await fiber.dispose()
  })
})

it('keeps its own instance off the generated Settings pages', () => omitsGeneratedPage(async (ctx) => {
  onTestFinished(() => ctx.fiber.dispose())
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  return ctx.plugin(HostPlugin)
}))
