/** Manager configuration through a real profile, ConfigEditor, and Loader. */
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { onTestFinished } from 'vitest'
import type { Context } from '@game-agent/kernel'
import Loader from '@game-agent/kernel-loader'
import { initProfile, mountRootInclude, readProfilePatches, type ProfileContext } from '@game-agent/app-boot'
import ConfigEditor from '@game-agent/config-editor'
import Settings from '@game-agent/settings'
import McpServerManager from '../src/index.ts'

/**
 * Mount the manager from an inherited bundle and optional user patch.
 * @param ctx - Test context carrying tools and optional credentials.
 * @param options - Manager entry id, base configuration, and user overrides.
 * @returns The profile and manager entry owned by the test.
 */
export async function managerProfile(ctx: Context, options: { id?: string; base?: unknown; user?: unknown } = {}) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'game-agent-mcp-manager-')))
  const contexts: Context[] = []
  onTestFinished(async () => {
    for (const context of contexts) await context.fiber.dispose()
    await rm(home, { recursive: true, force: true })
  })
  const dir = join(home, 'profile')
  initProfile(dir, ['test-mcp-bundle'])
  const bundle = join(dir, 'node_modules', 'test-mcp-bundle')
  mkdirSync(bundle, { recursive: true })
  writeFileSync(join(home, 'package.json'), '{"name":"test-installation"}\n')
  writeFileSync(join(bundle, 'package.json'), JSON.stringify({ name: 'test-mcp-bundle', version: '1.0.0', gameAgent: { bundle: { patch: 'game-agent.patch.yml' } } }))
  const id = options.id ?? 'mcp'
  writeFileSync(join(bundle, 'game-agent.patch.yml'), JSON.stringify([{ insert: [
    { id, name: 'kernel:mcp-manager', config: options.base ?? {} },
  ] }]))
  writeFileSync(join(dir, 'game-agent.yml'), '[]\n')
  const profile: ProfileContext = {
    name: 'test', startedBundles: ['test-mcp-bundle'], dir, patchPath: join(dir, 'game-agent.patch.yml'),
    installAnchor: join(home, 'package.json'), cwd: home, home, overlayPaths: [], telemetryDisabledEnv: undefined,
  }
  if (options.user !== undefined) writeFileSync(profile.patchPath, JSON.stringify([{ id, config: options.user }]))
  const start = async (context: Context) => {
    contexts.push(context)
    context.baseUrl = pathToFileURL(home).href + '/'
    context.provide('profileContext', profile)
    await context.plugin(Loader)
    context.loader.builtins['mcp-manager'] = McpServerManager
    await context.plugin(ConfigEditor)
    await context.plugin(Settings)
    await mountRootInclude(context, join(dir, 'game-agent.yml'), readProfilePatches('test', profile))
    await context.loader.await()
    return context.configEditor.entries().find(entry => entry.options.id === id)!
  }
  return { profile, entry: await start(ctx), start }
}
