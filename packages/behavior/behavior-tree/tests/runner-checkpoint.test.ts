/**
 * Responsibilities: Verify serializable behavior-tree progress across runner replacement.
 * Contracts: Deterministic state resumes without replaying process-local handles; tree identity is checked.
 * Constraints: No transport, timers, or model calls.
 */
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@game-agent/contracts'
import { ConditionRegistry, RUNNER_STATE_FORMAT, TREE_FORMAT, TreeRunner, type DecisionSpec, type HandleStatus, type TreeDefinition, type TreeHost } from '../src/index.ts'

class Host implements TreeHost {
  nowValue = 0
  cursor = 0
  readonly events: string[] = []
  readonly started: string[] = []
  readonly statuses = new Map<string, HandleStatus>()

  now(): number { return this.nowValue }
  startAction(action: string, _args: JsonObject, _path: string): string {
    const handle = `${action}-${this.started.length + 1}`
    this.started.push(handle)
    this.statuses.set(handle, { state: 'running' })
    return handle
  }
  startDecision(spec: DecisionSpec, _path: string): string { return this.startAction(spec.purpose, {}, '') }
  handleStatus(handle: string): HandleStatus { return this.statuses.get(handle) ?? { state: 'failed', reason: 'unknown handle' } }
  peekHandleStatus(handle: string): HandleStatus { return this.statuses.get(handle) ?? { state: 'failed', reason: 'unknown handle' } }
  currentCursor(): number { return this.cursor }
  countEventsAfter(cursor: number, eventType: string): number {
    return this.events.slice(cursor).filter(event => event === eventType).length
  }
}

function tree(root: TreeDefinition['root'], version = 1): TreeDefinition {
  return { format: TREE_FORMAT, id: 'checkpoint', version, root }
}

describe('TreeRunner checkpoint', () => {
  it('restores cooldowns and local blackboard values', () => {
    const host = new Host()
    const definition = tree({ type: 'cooldown', ms: 100, child: { type: 'set', key: 'local', value: 'kept' } })
    const first = new TreeRunner(definition, host, ConditionRegistry.withBuiltins())
    expect(first.tick()).toMatchObject({ status: 'success', wakeAt: 100 })
    const saved = first.checkpoint()
    expect(saved.format).toBe(RUNNER_STATE_FORMAT)
    const resumed = new TreeRunner(definition, host, ConditionRegistry.withBuiltins())
    resumed.restore(saved)
    expect(resumed.blackboard.get('local')).toBe('kept')
    expect(resumed.tick()).toMatchObject({ status: 'failure', wakeAt: 100 })
    expect(host.started).toEqual([])
  })

  it('preserves an event wait cursor and absolute deadline', () => {
    const host = new Host()
    const definition = tree({ type: 'wait-event', eventType: 'ready', timeoutMs: 100 })
    const first = new TreeRunner(definition, host, ConditionRegistry.withBuiltins())
    expect(first.tick()).toMatchObject({ status: 'running', wakeAt: 100 })
    host.events.push('ready')
    host.cursor = 1
    const resumed = new TreeRunner(definition, host, ConditionRegistry.withBuiltins())
    resumed.restore(first.checkpoint())
    expect(resumed.tick().status).toBe('success')
  })

  it('stores a completed handle outcome so a restart does not replay it', () => {
    const host = new Host()
    const definition = tree({ type: 'action', action: 'collect', store: 'outcome' })
    const first = new TreeRunner(definition, host, ConditionRegistry.withBuiltins())
    expect(first.tick().status).toBe('running')
    host.statuses.set('collect-1', { state: 'succeeded', output: { amount: 3 } })
    const resumed = new TreeRunner(definition, host, ConditionRegistry.withBuiltins())
    resumed.restore(first.checkpoint())
    expect(resumed.tick().status).toBe('success')
    expect(resumed.blackboard.get('outcome')).toEqual({ amount: 3 })
    expect(host.started).toEqual(['collect-1'])
  })

  it('rejects a snapshot from another tree identity', () => {
    const host = new Host()
    const saved = new TreeRunner(tree({ type: 'set', key: 'x', value: 1 }), host, ConditionRegistry.withBuiltins()).checkpoint()
    const changed = new TreeRunner(tree({ type: 'set', key: 'x', value: 1 }, 2), host, ConditionRegistry.withBuiltins())
    expect(() => changed.restore(saved)).toThrow(/Incompatible behavior tree checkpoint/)
  })

  it('rejects non-finite or duplicate persisted state', () => {
    const host = new Host()
    const definition = tree({ type: 'wait-event', eventType: 'ready', timeoutMs: 100 })
    const runner = new TreeRunner(definition, host, ConditionRegistry.withBuiltins())
    const saved = runner.checkpoint()
    expect(() => runner.restore({ ...saved, cooldowns: [{ path: 'root', readyAt: Number.NaN }] })).toThrow(/Invalid behavior tree cooldown checkpoint/)
    expect(() => runner.restore({ ...saved, blackboard: [{ key: 'same', value: 1 }, { key: 'same', value: 2 }] })).toThrow(/Invalid behavior tree blackboard checkpoint/)
  })
})
