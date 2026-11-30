/** Workspace byte reads traverse Gateway lookup and Connection's binary RPC response. */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import SessionStore from '@game-agent/session'
import TypertRegistry from '@game-agent/typert-registry'
import TypertGateway from '@game-agent/api-remote-gateway'
import RemoteAccessService from '@game-agent/api-remote-access'
import { ConnectionAuthentication, HostConnectionService } from '@game-agent/client-connection'
import { createWebConnectionRpc } from '@game-agent/client-connection/src/client/rpc.ts'
import WorkspaceFiles, { type WorkspaceByteReadOptions } from '../src/index.ts'
import { openWorkspace, type Runtime } from './rig.ts'

let rig: Runtime
let rpc: ReturnType<typeof createWebConnectionRpc>

beforeEach(async () => {
  rig = await openWorkspace('game-agent-workspace-binary-rpc-')
  const ctx = rig.ctx
  await ctx.plugin(SessionStore)
  await ctx.plugin(TypertRegistry)
  await ctx.plugin(RemoteAccessService)
  await ctx.plugin(TypertGateway)
  await ctx.plugin((scope) => { new ConnectionAuthentication(scope); new HostConnectionService(scope, []) })
  await ctx.plugin(WorkspaceFiles, {
    maxBytes: 8,
    maxFileBytes: 4,
    maxLines: 100,
    maxEntries: 100,
    search: { maxResults: 100, maxEntries: 1000, graceMs: 3000, timeoutMs: 30000, stderrMaxBytes: 65536 },
  })
  ctx.sessions.create(rig.scope.sessionId, { meta: { cwd: rig.workspace, origin: 'subagent' } })
  const connection = ctx.get('connection') as HostConnectionService
  const handler = connection.createSharedFetchHandler('/api')
  rpc = createWebConnectionRpc(async (path, init) => handler.fetch(new Request(new URL(path, 'http://host'), init), connection.browserPeer))
})

afterEach(async () => {
  await rig.ctx.fiber.dispose()
  await rig.dispose()
})

function read(path: string, options: WorkspaceByteReadOptions, signal = new AbortController().signal) {
  return rpc.call('/api', 'workspaceFiles/readBytes', { args: { workspaceFileScopeId: rig.scope.sessionId, path, options } }, signal)
}

it('returns complete binary contents through the ordinary Remote endpoint', async () => {
  const data = new Uint8Array([0, 128, 255, 1])
  await writeFile(join(rig.workspace, '字节.bin'), data)
  expect(await read('字节.bin', {})).toMatchObject({ ok: true, value: { offset: 0, eof: true, bytes: 4, data } })
  expect(rig.ctx.get('agents')).toBeUndefined()
})

it.each([
  [{}, [0, 1, 2, 3, 4, 5, 6, 7], 0, false],
  [{ offset: 7, length: 8 }, [7, 8, 9], 7, true],
  [{ offset: 10 }, [], 10, true],
])('preserves range %j without reading the whole oversized file', async (range, data, offset, eof) => {
  await writeFile(join(rig.workspace, 'base.html'), 'base')
  await writeFile(join(rig.workspace, 'large.bin'), new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]))
  const complete = vi.spyOn(rig.ctx.fs, 'readBytes')
  const window = vi.spyOn(rig.ctx.fs, 'readByteRange')
  expect(await read('large.bin', { baseFile: 'base.html', range })).toMatchObject({
    ok: true, value: { offset, eof, bytes: 10, data: new Uint8Array(data) },
  })
  expect(window).toHaveBeenCalledExactlyOnceWith(expect.anything(), { offset, length: 8 }, expect.any(AbortSignal))
  expect(complete).not.toHaveBeenCalled()
})

it('preserves full-file size failures and Gateway Session lookup failures', async () => {
  await writeFile(join(rig.workspace, 'large'), '12345')
  expect(await read('large', {})).toMatchObject({ ok: false, error: { code: 'workspace-file/too-large', details: { path: 'large', limit: 4 } } })
  expect(await rpc.call('/api', 'workspaceFiles/readBytes', { args: { workspaceFileScopeId: 'missing', path: 'large', options: {} } }))
    .toMatchObject({ ok: false, error: { code: 'gateway/lookup-not-found' } })
})

it.each([{}, { range: {} }])('propagates cancellation into the filesystem for options %j', async (options) => {
  await writeFile(join(rig.workspace, 'file'), 'data')
  const entered = Promise.withResolvers<undefined>()
  const controller = new AbortController()
  const abortable = async (signal: AbortSignal | undefined): Promise<Uint8Array> => {
    if (signal === undefined) throw new Error('read did not receive cancellation')
    entered.resolve(undefined)
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => { reject(signal.reason as Error) }, { once: true })
    })
  }
  if ('range' in options) vi.spyOn(rig.ctx.fs, 'readByteRange').mockImplementation((_target, _range, signal) => abortable(signal))
  else vi.spyOn(rig.ctx.fs, 'readBytes').mockImplementation((_target, signal) => abortable(signal))
  const failure = new Error('tab closed')
  const pending = read('file', options, controller.signal)
  const rejected = expect(pending).rejects.toBe(failure)
  try {
    await entered.promise
    controller.abort(failure)
    await rejected
  } finally {
    controller.abort(failure)
    await rejected
  }
})
