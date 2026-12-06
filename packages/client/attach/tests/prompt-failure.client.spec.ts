/**
 * Responsibilities: Verify attach exits with failure when prompt admission fails.
 * Contracts: A rejected prompt must not leave `--exit-on-idle` waiting for an event the Host will never emit.
 * Constraints: Client test (`*.client.*`); the Host, follow stream, and interactions use their public composition seams.
 */
import { Readable } from 'node:stream'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  connectToHost: vi.fn(),
  followSession: vi.fn(),
  installInteractions: vi.fn(),
}))

vi.mock('../src/connect.ts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/connect.ts')>(),
  connectToHost: mocks.connectToHost,
}))
vi.mock('../src/follow.ts', () => ({ followSession: mocks.followSession }))
vi.mock('../src/interactions.ts', () => ({ installInteractions: mocks.installInteractions }))

import { parseAttachArgs, type AttachArgs } from '../src/args.ts'
import { runAttach, type AttachIo } from '../src/index.ts'

function prepareRun(prompt: () => Promise<unknown>): { readonly args: AttachArgs; readonly io: AttachIo; readonly stdout: () => string } {
  let stdout = ''
  let stderr = ''
  const host = {
    ctx: {
      remote: {
        session: {
          prompt,
          state: async () => ({
            ok: true,
            value: { cursor: 0, active: true, running: false, queue: [], pendingInput: [] },
          }),
        },
      },
    },
    connection: { state: { getSnapshot: () => 'connected', subscribe: () => () => undefined } },
    close: async () => undefined,
  }
  mocks.connectToHost.mockResolvedValue(host)
  mocks.followSession.mockImplementation((_ctx: unknown, _sessionId: unknown, handlersValue: unknown) => {
    const handlers = handlersValue as {
      onAttached(info: { first: boolean; cursor: number }): void
      onSnapshot?(): void
    }
    handlers.onAttached({ first: true, cursor: 0 })
    handlers.onSnapshot?.()
    return { done: new Promise<void>(() => undefined), stop: async () => undefined }
  })
  mocks.installInteractions.mockReturnValue({
    pending: () => [], view: () => undefined, answerApproval: () => false,
    answerQuestion: () => undefined, dispose: () => undefined,
  })
  const args = parseAttachArgs(['http://127.0.0.1:3080/?token=test', '--session', 'session-1', '--exit-on-idle'])
  if (args.help) throw new Error('expected attach arguments')
  const io: AttachIo = {
    stdin: Readable.from(['send this message\n']),
    stdout: { write: (chunk) => { stdout += chunk } },
    stderr: { write: (chunk) => { stderr += chunk } },
    env: {},
    interactive: false,
  }
  return { args, io, stdout: () => stdout + stderr }
}

describe('attach prompt admission failures', () => {
  beforeEach(() => {
    mocks.connectToHost.mockReset()
    mocks.followSession.mockReset()
    mocks.installInteractions.mockReset()
  })

  it('exits nonzero when the Host rejects a prompt', async () => {
    const run = prepareRun(async () => ({ ok: false, error: { message: 'prompt rejected' } }))

    await expect(runAttach(run.args, run.io)).resolves.toBe(1)
    expect(run.stdout()).toContain('message not sent: prompt rejected')
  })

  it('reconciles a rejected prompt RPC and exits nonzero when it was not admitted', async () => {
    const run = prepareRun(async () => { throw new Error('prompt transport failed') })

    await expect(runAttach(run.args, run.io)).resolves.toBe(1)
    expect(run.stdout()).toContain('message not sent: prompt transport failed')
  })
})
