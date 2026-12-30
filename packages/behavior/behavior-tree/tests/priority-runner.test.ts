/**
 * Responsibilities: Exercise task selection, preemption, resumption, and completion across priority ticks.
 * Contracts: Each handle has an independent outcome. Tests control admission, time, and event delivery between ticks.
 * Constraints: Deterministic host only, with no transport, timers, or model calls.
 */
import { describe, expect, it } from 'vitest'
import {
  ConditionRegistry,
  TREE_FORMAT,
  TreeRunner,
  type HandleStatus,
  type NodeDefinition,
  type TaskNode,
  type TreeHost,
} from '../src/index.ts'

const enabled = (key: string) => ({ check: 'blackboard.equals', args: { key, value: true } })
const action = (name: string): NodeDefinition => ({ type: 'action', action: name })
const urgent: TaskNode = { type: 'task', priority: 10, when: [enabled('alarm')], child: action('respond') }

function schedule(children: readonly TaskNode[], maxConcurrent?: number) {
  const starts: string[] = []
  const polls: string[] = []
  const statuses = new Map<string, HandleStatus>()
  const events: string[] = []
  const clock = { time: 0 }
  function start(name: string) {
    const handle = `${name}-${starts.length + 1}`
    starts.push(handle)
    statuses.set(handle, { state: 'running' })
    return handle
  }
  const host: TreeHost = {
    now: () => clock.time,
    startAction: start,
    startDecision: spec => start(spec.purpose),
    handleStatus(handle) {
      polls.push(handle)
      const status = statuses.get(handle)
      if (status === undefined) throw new Error(`Unknown handle ${handle}`)
      return status
    },
    currentCursor: () => events.length,
    countEventsAfter: (cursor, type) => events.slice(cursor).filter(event => event === type).length,
  }
  const runner = new TreeRunner({
    format: TREE_FORMAT, id: 'tasks', version: 1,
    root: { type: 'priority', children, ...(maxConcurrent === undefined ? {} : { maxConcurrent }) },
  }, host, ConditionRegistry.withBuiltins())
  return { runner, host, statuses, starts, polls, events, clock }
}

describe('priority task selection', () => {
  it('fails without eligible work and requires every predicate only on admission', () => {
    const { runner, starts, statuses } = schedule([{ ...urgent, when: [enabled('alarm'), enabled('ready')] }])
    runner.blackboard.set('alarm', true)
    expect(runner.tick().status).toBe('failure')
    expect(starts).toEqual([])
    runner.blackboard.set('ready', true)
    expect(runner.tick().status).toBe('running')
    runner.blackboard.set('ready', false)
    statuses.set('respond-1', { state: 'succeeded' })
    expect(runner.tick().status).toBe('success')
    expect(starts).toEqual(['respond-1'])
  })

  it('defaults to one slot, preferring a running task over an earlier tie and otherwise using declaration order', () => {
    const { runner, starts, polls } = schedule([
      urgent,
      { type: 'task', priority: -1, child: action('low') },
      { type: 'task', priority: 10, child: action('left') },
      { type: 'task', priority: 10, child: action('right') },
    ])
    expect(runner.tick().status).toBe('running')
    runner.blackboard.set('alarm', true)
    expect(runner.tick().status).toBe('running')
    expect(starts).toEqual(['left-1'])
    expect(polls).toEqual(['left-1', 'left-1'])
  })

  it('protects the non-interruptible occupant and preempts only the other slot', () => {
    const { runner, host, starts, polls } = schedule([
      { type: 'task', priority: -5, interruptible: false, child: action('locked') },
      { type: 'task', priority: 1, interruptible: true, child: action('work') },
      urgent,
    ], 2)
    const interrupted: string[] = []
    host.interruptHandle = (handle, mode) => {
      interrupted.push(`${mode}:${handle}`)
      return 'retain'
    }
    expect(runner.tick().status).toBe('running')
    expect(starts).toEqual(['work-1', 'locked-2'])
    runner.blackboard.set('alarm', true)
    expect(runner.tick().status).toBe('running')
    expect(interrupted).toEqual(['suspend:work-1'])
    expect(polls.slice(2).sort()).toEqual(['locked-2', 'respond-3'])
  })
})

describe('priority task suspension', () => {
  it('resumes multiple interrupted tasks in order, preserving completed parallel children and cooldowns', () => {
    const { runner, starts, statuses, clock } = schedule([
      { type: 'task', priority: 0, child: { type: 'parallel', successThreshold: 2, children: [
        { type: 'cooldown', ms: 100, child: { type: 'set', key: 'entered', value: true } },
        action('long'),
      ] } },
      urgent,
      { type: 'task', priority: 20, when: [enabled('override')], child: action('override') },
    ])
    expect(runner.tick()).toMatchObject({ status: 'running', wakeAt: 100 })
    runner.blackboard.set('alarm', true)
    runner.tick()
    runner.blackboard.set('override', true)
    runner.tick()
    expect(starts).toEqual(['long-1', 'respond-2', 'override-3'])
    statuses.set('long-1', { state: 'succeeded' })
    statuses.set('respond-2', { state: 'succeeded' })
    statuses.set('override-3', { state: 'succeeded' })
    clock.time = 10
    expect(runner.tick()).toMatchObject({ status: 'running', wakeAt: 10 })
    expect(runner.tick()).toMatchObject({ status: 'running', wakeAt: 10 })
    expect(runner.tick().status).toBe('success')
    expect(starts).toEqual(['long-1', 'respond-2', 'override-3'])
    runner.blackboard.clear()
    expect(runner.tick()).toMatchObject({ status: 'failure', wakeAt: 100 })
    expect(runner.blackboard.has('entered')).toBe(false)
  })

  it('retains the handle by default and resumes the original sequence even when the admission predicate changes', () => {
    const { runner, host, starts, polls, statuses } = schedule([{
      type: 'task', priority: 0, when: [enabled('ready')],
      child: { type: 'sequence', children: [
        { type: 'set', key: 'marker', value: 'entered' },
        { type: 'action', action: 'work', store: 'result' },
      ] },
    }, urgent])
    const transitions: string[] = []
    host.onTask = (path, _task, status) => transitions.push(`${path}:${status}`)
    runner.blackboard.set('ready', true)
    expect(runner.tick().status).toBe('running')
    runner.blackboard.set('marker', 'advanced')
    runner.blackboard.set('ready', false)
    runner.blackboard.set('alarm', true)
    expect(runner.tick().status).toBe('running')
    statuses.set('work-1', { state: 'succeeded', output: 42 })
    statuses.set('respond-2', { state: 'succeeded' })
    expect(runner.tick()).toMatchObject({ status: 'running', wakeAt: 0 })
    expect(runner.blackboard.has('result')).toBe(false)
    expect(runner.tick().status).toBe('success')
    expect(runner.blackboard.get('marker')).toBe('advanced')
    expect(runner.blackboard.get('result')).toBe(42)
    expect(starts).toEqual(['work-1', 'respond-2'])
    expect(polls).toEqual(['work-1', 'respond-2', 'respond-2', 'work-1'])
    expect(transitions).toEqual([
      'root/0:started', 'root/0:suspended', 'root/1:started', 'root/1:success', 'root/0:resumed', 'root/0:success',
    ])
  })

  it('discards active and retained handles together when replacing the priority subtree', () => {
    const { runner, host, starts } = schedule([{ type: 'task', priority: 0, child: action('work') }, urgent])
    const interruptions: string[] = []
    host.interruptHandle = (handle, mode) => {
      interruptions.push(`${mode}:${handle}`)
      return 'retain'
    }
    expect(runner.tick().status).toBe('running')
    runner.blackboard.set('alarm', true)
    expect(runner.tick().status).toBe('running')
    expect(interruptions).toEqual(['suspend:work-1'])
    runner.replaceTree({ ...runner.definition, version: 2, root: { type: 'condition', check: 'always' } })
    expect(interruptions.slice(1).sort()).toEqual(['discard:respond-2', 'discard:work-1'])
    expect(runner.tick().status).toBe('success')
    expect(starts).toEqual(['work-1', 'respond-2'])
  })

  it('restarts a suspended decision only when the host invalidated its handle', () => {
    const { runner, host, starts, statuses } = schedule([{
      type: 'task', priority: 0,
      child: { type: 'decision', purpose: 'choose', tools: ['work'], maxProposals: 1, timeoutMs: 500 },
    }, urgent])
    const interruptions: string[] = []
    host.interruptHandle = (handle, mode) => {
      interruptions.push(`${mode}:${handle}`)
      statuses.delete(handle)
      return 'restart'
    }
    expect(runner.tick().status).toBe('running')
    runner.blackboard.set('alarm', true)
    expect(runner.tick().status).toBe('running')
    statuses.set('respond-2', { state: 'succeeded' })
    expect(runner.tick().status).toBe('running')
    expect(runner.tick().status).toBe('running')
    expect(starts).toEqual(['choose-1', 'respond-2', 'choose-3'])
    statuses.set('choose-3', { state: 'succeeded' })
    expect(runner.tick().status).toBe('success')
    expect(interruptions).toEqual(['suspend:choose-1'])
  })

  it.each([true, false])('preserves the wait cursor and absolute deadline across suspension with event arrival %s', (arrival) => {
    const { runner, events, clock, statuses } = schedule([{
      type: 'task', priority: 0, child: { type: 'wait-event', eventType: 'ready', timeoutMs: 100 },
    }, urgent])
    events.push('ready')
    expect(runner.tick()).toMatchObject({ status: 'running', wakeAt: 100 })
    clock.time = 20
    runner.blackboard.set('alarm', true)
    expect(runner.tick().status).toBe('running')
    clock.time = 60
    if (arrival) events.push('ready')
    statuses.set('respond-1', { state: 'succeeded' })
    expect(runner.tick().status).toBe('running')
    if (arrival) {
      expect(runner.tick().status).toBe('success')
    } else {
      expect(runner.tick()).toMatchObject({ status: 'running', wakeAt: 100 })
      clock.time = 100
      expect(runner.tick().status).toBe('failure')
    }
  })
})

describe('priority round completion', () => {
  it('requires a new rising edge to re-admit a completed task during the same round', () => {
    const { runner, starts, statuses } = schedule([urgent, { type: 'task', priority: 0, child: action('work') }], 2)
    runner.blackboard.set('alarm', true)
    expect(runner.tick().status).toBe('running')
    statuses.set('respond-1', { state: 'succeeded' })
    expect(runner.tick().status).toBe('running')
    expect(runner.tick().status).toBe('running')
    expect(starts).toEqual(['respond-1', 'work-2'])
    runner.blackboard.set('alarm', false)
    expect(runner.tick().status).toBe('running')
    runner.blackboard.set('alarm', true)
    expect(runner.tick().status).toBe('running')
    expect(starts).toEqual(['respond-1', 'work-2', 'respond-3'])
    statuses.set('respond-3', { state: 'succeeded' })
    statuses.set('work-2', { state: 'succeeded' })
    expect(runner.tick().status).toBe('success')
  })

  it('waits for admitted peers while remembering a failure, then starts a fresh round', () => {
    const { runner, starts, statuses } = schedule([
      { type: 'task', priority: 1, child: action('first') },
      { type: 'task', priority: 0, child: action('second') },
    ], 2)
    expect(runner.tick().status).toBe('running')
    statuses.set('first-1', { state: 'failed', reason: 'declined' })
    expect(runner.tick().status).toBe('running')
    statuses.set('second-2', { state: 'succeeded' })
    expect(runner.tick().status).toBe('failure')
    expect(starts).toEqual(['first-1', 'second-2'])
    expect(runner.tick().status).toBe('running')
    expect(starts).toEqual(['first-1', 'second-2', 'first-3', 'second-4'])
  })
})
