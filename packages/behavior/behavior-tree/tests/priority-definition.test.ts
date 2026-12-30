/**
 * Responsibilities: Verify priority task definitions, catalog checks, and immutable editor paths.
 * Contracts: A priority node contains only tasks. Each task wraps one child and can admit a list of pure predicates.
 * Constraints: Definition tests do not run tasks, schedule timers, or reach a game.
 */
import { describe, expect, it } from 'vitest'
import {
  NODE_TYPES,
  TREE_FORMAT,
  childrenOf,
  insertChild,
  listNodes,
  nodeAt,
  removeNode,
  replaceNode,
  validateTreeDefinition,
  type PriorityNode,
  type TaskNode,
  type TreeDefinition,
} from '../src/index.ts'

const task: TaskNode = { type: 'task', priority: 0, child: { type: 'action', action: 'run' } }
const root: PriorityNode = { type: 'priority', children: [task] }
const tree: TreeDefinition = { format: TREE_FORMAT, id: 'tasks', version: 1, root }
const catalogs = { actions: new Set(['run']), conditions: new Set(['ready', 'enabled']) }

function problemsOf(candidate: unknown) {
  const result = validateTreeDefinition({ ...tree, root: candidate }, catalogs)
  if (result.ok) throw new Error('Expected an invalid definition')
  return result.problems
}

describe('priority definitions', () => {
  it('accepts defaults, signed priorities, and multiple catalog predicates without mutating the definition', () => {
    expect(NODE_TYPES).toEqual(expect.arrayContaining(['priority', 'task']))
    expect(validateTreeDefinition(tree, catalogs)).toStrictEqual({ ok: true, tree })
    const tasks: PriorityNode = {
      type: 'priority',
      maxConcurrent: 2,
      children: [
        { ...task, name: 'backup', priority: Number.MIN_SAFE_INTEGER, interruptible: false },
        { ...task, priority: Number.MAX_SAFE_INTEGER, when: [{ check: 'ready' }, { check: 'enabled', args: { key: 'x' } }] },
      ],
    }
    const definition = { ...tree, root: tasks }
    expect(validateTreeDefinition(definition, catalogs)).toStrictEqual({ ok: true, tree: definition })
    expect(childrenOf(tasks)).toEqual(tasks.children)
    expect(childrenOf(task)).toEqual([task.child])
  })

  it.each([0, -1, 1.5, 2, '1', null])('rejects maxConcurrent %j for one task', (maxConcurrent) => {
    expect(problemsOf({ ...root, maxConcurrent })).toEqual([
      { path: 'root', message: 'maxConcurrent must be an integer between 1 and the number of children' },
    ])
  })

  it('checks both sides of the priority and task relationship', () => {
    expect(problemsOf({ ...root, children: [] })).toEqual([{ path: 'root', message: 'children must be a non-empty array' }])
    expect(problemsOf({ ...root, children: [task.child] })).toEqual([{ path: 'root/0', message: 'priority children must be task nodes' }])
    const message = 'task must be a direct child of priority'
    expect(problemsOf(task)).toEqual([{ path: 'root', message }])
    expect(problemsOf({ type: 'sequence', children: [task] })).toEqual([{ path: 'root/0', message }])
    expect(problemsOf({ ...root, children: [{ ...task, child: task }] })).toEqual([{ path: 'root/0/0', message }])
  })

  it.each([
    [{ type: 'task', child: task.child }, 'priority must be a safe integer'],
    [{ ...task, priority: 1.5 }, 'priority must be a safe integer'],
    [{ ...task, priority: Number.MAX_SAFE_INTEGER + 1 }, 'priority must be a safe integer'],
    [{ ...task, interruptible: 0 }, 'interruptible must be a boolean'],
    [{ ...task, when: true }, 'when must be a non-empty array'],
    [{ ...task, when: [] }, 'when must be a non-empty array'],
    [{ ...task, when: [null] }, 'when[0] must be a predicate with only check and optional args'],
    [{ ...task, when: [{ check: 'ready', action: 'run' }] }, 'when[0] must be a predicate with only check and optional args'],
    [{ ...task, when: [{ check: ' ' }] }, 'when[0] check must be a non-empty string'],
    [{ ...task, when: [{ check: 'ready', args: [] }] }, 'when[0] args must be an object'],
  ] as const)('rejects malformed task fields in %j', (candidate, message) => {
    expect(problemsOf({ ...root, children: [candidate] })).toEqual([{ path: 'root/0', message }])
  })

  it('identifies missing child nodes and reports unknown conditions and actions at the owning paths', () => {
    const missing = { type: 'task', priority: 1 }
    const unknown = { ...task, when: [{ check: 'ready' }, { check: 'missing' }], child: { type: 'action', action: 'absent' } }
    expect(problemsOf({ ...root, children: [missing, unknown] })).toEqual([
      { path: 'root/0/0', message: 'node must be an object' },
      { path: 'root/1', message: 'when[1] unknown condition missing' },
      { path: 'root/1/0', message: 'unknown action absent' },
    ])
  })
})

describe('editing priority tasks', () => {
  it('keeps paths in definition order and edits a task child without changing its guard', () => {
    const urgent: TaskNode = { ...task, priority: 100, when: [{ check: 'ready' }] }
    const inserted = insertChild(tree, 'root', 1, urgent)
    const replaced = replaceNode(inserted, 'root/1/0', { type: 'set', key: 'x', value: true })
    expect(listNodes(replaced).map(({ path, node }) => [path, node.type])).toEqual([
      ['root', 'priority'], ['root/0', 'task'], ['root/0/0', 'action'], ['root/1', 'task'], ['root/1/0', 'set'],
    ])
    expect(nodeAt(replaced, 'root/1')).toMatchObject({ priority: 100, when: [{ check: 'ready' }] })
    expect(nodeAt(inserted, 'root/1')).toEqual(urgent)
    const removed = removeNode(replaced, 'root/1')
    expect(removed).toStrictEqual({ ...tree, version: 4 })
    expect(validateTreeDefinition(replaced, catalogs).ok).toBe(true)
  })

  it('rejects edits that break the parent type or the single task child', () => {
    expect(() => insertChild(tree, 'root', 0, task.child)).toThrow('priority children must be task nodes')
    expect(() => replaceNode(tree, 'root/0', task.child)).toThrow('priority children must be task nodes')
    expect(() => replaceNode(tree, 'root/0/0', task)).toThrow('task must be a direct child of priority')
    expect(() => replaceNode(tree, 'root', task)).toThrow('task must be a direct child of priority')
    expect(() => removeNode(tree, 'root/0/0')).toThrow('task must keep exactly one child')
  })
})
