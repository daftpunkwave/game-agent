import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { createSnapshotStore } from '@game-agent/client-store'
import { RemoteError } from '@game-agent/client-test-runtime'
import type { Resources, ResourceSnapshot } from '@game-agent/client-resources/client'
import type { WorkspaceFileStat } from '@game-agent/api-workspace-files/types'
import { ResourceGroup } from '../src/client/document/resource-group.ts'

function rig() {
  const state = createSnapshotStore<ResourceSnapshot<WorkspaceFileStat>>({ status: 'loading', value: undefined, failure: undefined })
  const release = vi.fn()
  const source = {
    getSnapshot: () => state.getSnapshot(),
    subscribe: (listener: () => void) => {
      const off = state.subscribe(listener)
      return () => { off(); release() }
    },
  }
  const resources: Resources = { source: vi.fn(() => source), register: () => () => {}, pin: vi.fn() }
  const changed = vi.fn()
  const group = new ResourceGroup(resources, changed)
  onTestFinished(() => { group.close() })
  const version = (version: string): void => {
    state.set({ status: 'live', value: { absolutePath: '/style.css', version }, failure: undefined })
  }
  return { group, changed, version, release, state, resources }
}

describe('ResourceGroup', () => {
  it('scopes Session file metadata before subscribing and shares normalized dependency membership', () => {
    const h = rig()
    const address = 'game-agent-resource://file/session/s-1/style.css'
    const scoped = `${address}?workspaceOnly=1`
    h.group.add(`${address}?workspaceOnly=0#old`)
    h.group.add(scoped)
    h.group.set([`${address}#current`])
    expect(h.resources.source).toHaveBeenCalledExactlyOnceWith(scoped)
    expect(h.resources.pin).not.toHaveBeenCalled()
    expect(h.release).not.toHaveBeenCalled()
    h.version('v1')
    expect(h.changed).not.toHaveBeenCalled()
    h.version('v2')
    expect(h.changed).toHaveBeenCalledOnce()
    h.group.close()
    expect(h.release).toHaveBeenCalledOnce()
  })

  it('scopes every Session file in replacement membership without modifying unrelated resource addresses', () => {
    const h = rig()
    const first = 'game-agent-resource://file/session/s-1/style.css'
    const second = 'game-agent-resource://file/session/s-2/C:/work/theme.css'
    const other = 'game-agent-resource://asset/theme?existing=1#part'
    h.group.set([`${first}?workspaceOnly=0`, `${second}#old`, other])
    expect(h.resources.source).toHaveBeenNthCalledWith(1, `${first}?workspaceOnly=1`)
    expect(h.resources.source).toHaveBeenNthCalledWith(2, `${second}?workspaceOnly=1`)
    expect(h.resources.source).toHaveBeenNthCalledWith(3, other)
    h.group.set([second, other])
    expect(h.resources.source).toHaveBeenCalledTimes(3)
    expect(h.release).toHaveBeenCalledOnce()
    h.group.close()
    expect(h.release).toHaveBeenCalledTimes(3)
    expect(h.resources.pin).not.toHaveBeenCalled()
  })

  it('uses initial metadata as a baseline and invalidates only on later changes', () => {
    const h = rig()
    h.group.add('style.css')
    h.version('v2')
    expect(h.changed).not.toHaveBeenCalled()
    h.version('v3')
    expect(h.changed).toHaveBeenCalledOnce()
    h.group.close()
  })

  it('subscribes to an existing member only once', () => {
    const h = rig()
    h.group.add('style.css')
    h.version('v2')
    h.group.add('style.css')
    expect(h.changed).not.toHaveBeenCalled()
    h.version('v3')
    expect(h.changed).toHaveBeenCalledOnce()
    h.group.close()
  })

  it('ignores repeated metadata and stops observing after close', () => {
    const h = rig()
    h.version('v1')
    h.group.add('style.css')
    h.version('v1')
    expect(h.changed).not.toHaveBeenCalled()
    h.version('v2')
    expect(h.changed).toHaveBeenCalledOnce()
    h.group.close()
    h.version('v3')
    expect(h.changed).toHaveBeenCalledOnce()
  })

  it('shares membership and releases members absent from the next document', () => {
    const h = rig()
    h.group.add('style.css')
    h.group.add('style.css')
    h.group.set(['style.css', 'script.js'])
    h.group.set(['script.js'])
    expect(h.release).toHaveBeenCalledOnce()
    h.group.close()
    h.group.close()
    expect(h.release).toHaveBeenCalledTimes(2)
  })

  it('invalidates on failure and recovery without repeating an unchanged failure', () => {
    const h = rig()
    h.group.add('style.css')
    h.version('v1')
    const failed = {
      ...h.state.getSnapshot(), status: 'failed' as const,
      failure: new RemoteError('workspace-file/not-found', 'File missing', { path: 'style.css' }),
    }
    h.state.set(failed)
    expect(h.changed).toHaveBeenCalledOnce()
    h.state.set({ ...failed })
    expect(h.changed).toHaveBeenCalledOnce()
    h.version('v1')
    expect(h.changed).toHaveBeenCalledTimes(2)
  })
})
