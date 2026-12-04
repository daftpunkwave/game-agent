/** The `stat` endpoint: the same gates as `read`, answering identity and freshness without content. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { FsVersion } from '@game-agent/fs'
import { brandString } from '@game-agent/brand'
import { failureOf, openWorkspace, signal, type Runtime } from './rig.ts'

let rig: Runtime

beforeEach(async () => {
  rig = await openWorkspace('game-agent-workspace-files-stat-')
})

afterEach(async () => {
  await rig.dispose()
})

describe('workspaceFiles.statPreview', () => {
  it('returns the same metadata for a regular file inside the workspace', async () => {
    const path = join(rig.workspace, 'notes.txt')
    await writeFile(path, 'hello\n', 'utf8')
    const endpoint = rig.endpoint()
    const expected = await endpoint.stat(rig.scope, path, signal())
    expect(await endpoint.statPreview(rig.scope, 'notes.txt', signal())).toEqual(expected)
    expect(await endpoint.statPreview(rig.scope, path, signal())).toEqual(expected)
  })

  it('refuses outside metadata without changing the general filesystem stat contract', async () => {
    const path = join(rig.outside, 'secret.txt')
    await writeFile(path, 'outside', 'utf8')
    const endpoint = rig.endpoint()
    const stat = vi.spyOn(rig.ctx.fs, 'stat')
    for (const request of [path, '../outside/secret.txt']) {
      expect(await failureOf(endpoint.statPreview(rig.scope, request, signal())))
        .toEqual({ code: 'workspace-file/outside-workspace', details: { path: request } })
    }
    expect(stat).not.toHaveBeenCalled()
    expect(await endpoint.stat(rig.scope, path, signal())).toMatchObject({ bytes: 7 })
  })

  it('refuses an ancestor link escaping the workspace', async () => {
    await writeFile(join(rig.outside, 'secret.txt'), 'outside', 'utf8')
    await symlink(rig.outside, join(rig.workspace, 'alias'), 'junction')
    expect(await failureOf(rig.endpoint().statPreview(rig.scope, 'alias/secret.txt', signal())))
      .toEqual({ code: 'workspace-file/outside-workspace', details: { path: 'alias/secret.txt' } })
  })
})

describe('workspaceFiles.stat', () => {
  it('returns the absolute path, a version, and the byte size', async () => {
    await writeFile(join(rig.workspace, 'notes.txt'), 'hello\n', 'utf8')
    const result = await rig.endpoint().stat(rig.scope, 'notes.txt', signal())
    expect(result.absolutePath).toBe(rig.ctx.fs.processPath(await rig.ctx.fs.resolve(join(rig.workspace, 'notes.txt'))))
    expect(result.version.length).toBeGreaterThan(0)
    expect(result.bytes).toBe(6)
  })

  it('answers with the version a read of the same file reports, and a new one after a write', async () => {
    const path = join(rig.workspace, 'notes.txt')
    await writeFile(path, 'one\n', 'utf8')
    const endpoint = rig.endpoint()
    const before = await endpoint.stat(rig.scope, 'notes.txt', signal())
    const page = await endpoint.read(rig.scope, 'notes.txt', {}, signal())
    expect(page.version).toBe(before.version)
    await writeFile(path, 'one\ntwo\n', 'utf8')
    const after = await endpoint.stat(rig.scope, 'notes.txt', signal())
    expect(after.version).not.toBe(before.version)
    expect(after.bytes).toBe(8)
  })

  it('rejects under a signal the caller already aborted, before any path resolves', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(rig.endpoint().stat(rig.scope, 'notes.txt', controller.signal)).rejects.toThrow()
  })

  it('resolves the workspace root and then the file under the caller\'s signal', async () => {
    await writeFile(join(rig.workspace, 'notes.txt'), 'hello\n', 'utf8')
    const fs = rig.ctx.fs
    const original = fs.resolve.bind(fs)
    const spy = vi.spyOn(fs, 'resolve').mockImplementation((path, opts) => original(path, opts))
    const controller = new AbortController()
    await rig.endpoint().stat(rig.scope, 'notes.txt', controller.signal)
    expect(spy.mock.calls.map(([, opts]) => opts?.signal)).toEqual([controller.signal, controller.signal])
    spy.mockRestore()
  })

  it('omits bytes when the backend reports no size', async () => {
    await writeFile(join(rig.workspace, 'notes.txt'), 'hello\n', 'utf8')
    vi.spyOn(rig.ctx.fs, 'stat').mockResolvedValue({ version: brandString<FsVersion>('v-sizeless'), type: 'file' })
    const result = await rig.endpoint().stat(rig.scope, 'notes.txt', signal())
    expect(result).toEqual({ absolutePath: result.absolutePath, version: 'v-sizeless' })
  })

  it('accepts outside files and refuses symlinks, directories, missing and empty paths', async () => {
    await writeFile(join(rig.outside, 'secret.txt'), 'no', 'utf8')
    await symlink(join(rig.outside, 'secret.txt'), join(rig.workspace, 'link.txt'))
    await mkdir(join(rig.workspace, 'src'))
    const endpoint = rig.endpoint()
    expect(await failureOf(endpoint.stat(rig.scope, 'link.txt', signal()))).toMatchObject({
      code: 'workspace-file/not-regular-file',
      details: { kind: 'symlink' },
    })
    expect((await failureOf(endpoint.stat(rig.scope, 'src', signal()))).details).toMatchObject({ kind: 'directory' })
    expect(await endpoint.stat(rig.scope, join(rig.outside, 'secret.txt'), signal())).toMatchObject({ bytes: 2 })
    expect((await failureOf(endpoint.stat(rig.scope, 'nope.txt', signal()))).code).toBe('workspace-file/not-found')
    expect((await failureOf(endpoint.stat(rig.scope, '', signal()))).code).toBe('gateway/bad-request')
  })
})
