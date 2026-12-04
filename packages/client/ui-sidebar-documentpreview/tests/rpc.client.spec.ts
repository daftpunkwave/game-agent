/**
 * The address-to-read translation: a `game-agent-resource://file/session/<id>/<path>`
 * address names the session the read runs under and the workspace-relative path
 * it hands the Host; absolute paths also travel inside the Session address.
 * An address without a Session fails loud.
 */
import { describe, expect, it, vi } from 'vitest'
import { sessionFileAddress } from '@game-agent/util-workspace-path'
import { createReadPage, hostFileOf, previewResourceAddress } from '../src/client/rpc.ts'
import type { ReadWorkspaceFilePage, WorkspaceFilesReadRemote } from '../src/client/index.ts'
import { ADDRESS, FILE, PATH, SESSION, page } from './fixtures.client.ts'

describe('hostFileOf', () => {
  it('reads the session and the decoded relative path out of a session file address', () => {
    expect(hostFileOf(ADDRESS)).toEqual(FILE)
    expect(hostFileOf('game-agent-resource://file/session/s%2F1/work/a%20b%23c.md')).toEqual({ sessionId: 's/1', path: 'work/a b#c.md' })
  })

  it.each(['/etc/hosts', 'C:/w/a b.md', '//host/share/a b.md'])('preserves the Session address\'s absolute path %s for the Host', (path) => {
    expect(hostFileOf(sessionFileAddress(SESSION, path))).toEqual({ sessionId: SESSION, path })
  })

  it('throws for an address that is not a Session file address', () => {
    for (const address of [
      'game-agent-resource://file/absolute/etc/hosts', 'game-agent-resource://file/absolute/C:/w/a.md',
      'game-agent-resource://file/shared/team/notes.md', 'game-agent-resource://file/session', 'file:///work/notes.md', 'sidebar://guide',
    ]) {
      expect(() => hostFileOf(address)).toThrow('not a session file address')
    }
  })
})

describe('previewResourceAddress', () => {
  it.each([
    ADDRESS,
    `${ADDRESS}?workspaceOnly=0&other=1#L8`,
    `${ADDRESS}#L8?workspaceOnly=0`,
    `${ADDRESS}?workspaceOnly=1`,
  ])('scopes Session metadata and replaces query and fragment suffixes: %s', (address) => {
    const scoped = `${ADDRESS}?workspaceOnly=1`
    expect(previewResourceAddress(address)).toBe(scoped)
    expect(previewResourceAddress(scoped)).toBe(scoped)
    expect(hostFileOf(scoped)).toEqual(FILE)
  })

  it.each(['relative/a #b?.md', '../notes.md', '/host/notes.md', 'C:/work/a #b?.md', '//host/share/a.md'])('preserves the original encoded Session file syntax for %s', (path) => {
    const address = sessionFileAddress('s/#?', path)
    const scoped = previewResourceAddress(`${address}?discard=1#discard`)
    expect(scoped).toBe(`${address}?workspaceOnly=1`)
    expect(hostFileOf(scoped)).toEqual({ sessionId: 's/#?', path })
  })

  it.each([
    'game-agent-resource://file/absolute/host/notes.md?existing=1#L2',
    'game-agent-resource://file/session//notes.md?existing=1#L2',
    'game-agent-resource://file/session/s-1/%ZZ.md?existing=1#L2',
    'game-agent-resource://file/session/s-1',
    'game-agent-resource://file/shared/team/notes.md?existing=1',
    'game-agent-resource://other/session/s-1/notes.md?existing=1',
    'file:///work/notes.md?existing=1#L2',
    'sidebar://guide',
  ])('leaves non-Session resources and invalid file addresses unchanged: %s', (address) => {
    expect(previewResourceAddress(address)).toBe(address)
  })
})

describe('createReadPage', () => {
  it('binds the paged read to the Remote with a workspace-only range and the requested offset', async () => {
    const read = vi.fn<WorkspaceFilesReadRemote['workspaceFiles']['read']>(() => Promise.resolve(page(4, ['d'], true)))
    const signal = new AbortController().signal
    const readPage: ReadWorkspaceFilePage = createReadPage({ workspaceFiles: { read } })
    await expect(readPage(SESSION, PATH, 4, signal)).resolves.toEqual(page(4, ['d'], true))
    expect(read).toHaveBeenCalledExactlyOnceWith(SESSION, PATH, { offset: 4, workspaceOnly: true }, signal)
  })
})
