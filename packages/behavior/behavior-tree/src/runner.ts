/**
 * Responsibilities: Execute a behavior tree one tick at a time on the agent side, tracking long-running actions and decisions through host handles.
 * Contracts: `tick` is synchronous and deterministic for a given host; asynchronous work is started through the host and polled by handle; `wakeAt` reports the next time-driven change so callers never busy-poll.
 * Constraints: The runner never talks to a game or a model directly; it sees only the blackboard, the host, and registered conditions.
 */
import { isJsonObject, type JsonObject, type JsonValue } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import type { ConditionRegistry } from './conditions.ts'
import { ROOT_PATH, childPath, type NodeDefinition, type PriorityNode, type TaskNode, type TreeDefinition } from './definition.ts'
import { isWithinWindows, nextWindowBoundary } from './schedule.ts'

/** Result of evaluating one node. */
export type NodeStatus = 'success' | 'failure' | 'running'

/** Progress of asynchronous work started by an action or decision node. */
export type HandleStatus =
  | { readonly state: 'running' }
  | { readonly state: 'succeeded'; readonly output?: JsonValue }
  | { readonly state: 'failed'; readonly reason: string }

/** Versioned serializable state for a runner that is safe to restore after a process restart. */
export const RUNNER_STATE_FORMAT = 'game-agent.tree-state/v1'

type RunnerStateCheckpoint =
  | { readonly kind: 'index'; readonly index: number }
  | { readonly kind: 'parallel'; readonly results: readonly (NodeStatus | undefined)[] }
  | { readonly kind: 'priority'; readonly tasks: readonly { readonly index: number; readonly phase: 'running' | 'suspended' | 'finished' }[]; readonly failed: boolean }
  | { readonly kind: 'wait'; readonly sinceCursor: number; readonly deadline: number }
  | { readonly kind: 'resolved'; readonly status: Exclude<HandleStatus, { state: 'running' }> }

/** Durable state of the deterministic part of a behavior tree. In-flight handles are intentionally omitted. */
export interface TreeRunnerCheckpoint {
  readonly format: typeof RUNNER_STATE_FORMAT
  readonly treeId: string
  readonly treeVersion: number
  readonly treeSignature: string
  readonly blackboard: readonly { readonly key: string; readonly value: JsonValue }[]
  readonly states: readonly { readonly path: string; readonly state: RunnerStateCheckpoint }[]
  readonly cooldowns: readonly { readonly path: string; readonly readyAt: number }[]
}

/** Stable JSON signature used to bind a checkpoint to the exact tree definition. */
export function treeRunnerSignature(tree: TreeDefinition): string {
  return stableJson(tree)
}

/** Parameters of one AI decision requested by a decision node. */
export interface DecisionSpec {
  readonly purpose: string
  readonly tools: readonly string[]
  readonly maxProposals: number
  readonly timeoutMs: number
}

/** Services the runner needs from the agent runtime. */
export interface TreeHost {
  now(): number
  /** Start a game command; returns a handle polled through `handleStatus`. */
  startAction(action: string, args: JsonObject, nodePath: string): string
  /** Start a bounded model decision; returns a handle polled through `handleStatus`. */
  startDecision(spec: DecisionSpec, nodePath: string): string
  handleStatus(handle: string): HandleStatus
  /** Read a handle without consuming its terminal result while creating a checkpoint. */
  peekHandleStatus?(handle: string): HandleStatus
  /** Restart only work known to be unsent. Without this hook suspended handles are polled on resume. */
  interruptHandle?(handle: string, mode: 'suspend' | 'discard'): 'restart' | 'retain'
  /** Report task transitions without emitting a new event on every poll. */
  onTask?(path: string, task: TaskNode, status: 'started' | 'suspended' | 'resumed' | 'success' | 'failure'): void
  /** Cursor of the newest inbox event. */
  currentCursor(): number
  /** Number of inbox events of `eventType` newer than `cursor`. */
  countEventsAfter(cursor: number, eventType: string): number
}

/** Completion of a leaf node, reported for monitoring. */
export interface LeafOutcome {
  readonly path: string
  readonly node: NodeDefinition
  readonly status: Exclude<NodeStatus, 'running'>
  readonly reason?: string
}

/** Result of one tick. */
export interface TickResult {
  readonly status: NodeStatus
  /** Earliest time at which a timer-driven node may change its outcome. */
  readonly wakeAt?: number
  readonly visited: number
}

interface PriorityState {
  readonly kind: 'priority'
  readonly tasks: Map<number, 'running' | 'suspended' | 'finished'>
  failed: boolean
}

type NodeState =
  | PriorityState
  | { readonly kind: 'index'; readonly index: number }
  | { readonly kind: 'parallel'; readonly results: readonly (NodeStatus | undefined)[] }
  | { readonly kind: 'handle'; readonly handle: string }
  | { readonly kind: 'resolved'; readonly status: Exclude<HandleStatus, { state: 'running' }> }
  | { readonly kind: 'wait'; readonly sinceCursor: number; readonly deadline: number }

const BLACKBOARD_REFERENCE = '$blackboard'

/** Agent-side behavior tree executor. */
export class TreeRunner {
  /** Shared memory of the tree; survives tree replacement. */
  readonly blackboard = new Map<string, JsonValue>()
  private tree: TreeDefinition
  private readonly host: TreeHost
  private readonly conditions: ConditionRegistry
  private readonly onLeaf: ((outcome: LeafOutcome) => void) | undefined
  private readonly states = new Map<string, NodeState>()
  private readonly cooldowns = new Map<string, number>()
  private wakeAt: number | undefined
  private visited = 0

  constructor(tree: TreeDefinition, host: TreeHost, conditions: ConditionRegistry, onLeaf?: (outcome: LeafOutcome) => void) {
    this.tree = tree
    this.host = host
    this.conditions = conditions
    this.onLeaf = onLeaf
  }

  /** Definition currently executed. */
  get definition(): TreeDefinition {
    return this.tree
  }

  /** Capture deterministic tree progress without serializing process-local action or model handles. */
  checkpoint(): TreeRunnerCheckpoint {
    const states: { path: string; state: RunnerStateCheckpoint }[] = []
    for (const [path, state] of this.states) {
      if (state.kind === 'handle') {
        const status = this.host.peekHandleStatus?.(state.handle)
        if (status?.state === 'succeeded') states.push({ path, state: { kind: 'resolved', status: structuredClone(status) } })
      } else if (state.kind === 'priority') {
        states.push({ path, state: {
          kind: 'priority',
          failed: state.failed,
          tasks: [...state.tasks.entries()].map(([index, phase]) => ({ index, phase })).sort((left, right) => left.index - right.index),
        } })
      } else if (state.kind === 'parallel') states.push({ path, state: { kind: 'parallel', results: [...state.results] } })
      else if (state.kind === 'index') states.push({ path, state: { kind: 'index', index: state.index } })
      else if (state.kind === 'resolved') {
        if (state.status.state === 'succeeded') states.push({ path, state: { kind: 'resolved', status: structuredClone(state.status) } })
      } else states.push({ path, state: { kind: 'wait', sinceCursor: state.sinceCursor, deadline: state.deadline } })
    }
    states.sort((left, right) => left.path.localeCompare(right.path))
    return {
      format: RUNNER_STATE_FORMAT,
      treeId: this.tree.id,
      treeVersion: this.tree.version,
      treeSignature: treeRunnerSignature(this.tree),
      blackboard: [...this.blackboard.entries()].map(([key, value]) => ({ key, value: structuredClone(value) })).sort((left, right) => left.key.localeCompare(right.key)),
      states,
      cooldowns: [...this.cooldowns.entries()].map(([path, readyAt]) => ({ path, readyAt })).sort((left, right) => left.path.localeCompare(right.path)),
    }
  }

  /** Restore deterministic progress. Unknown in-flight handles are discarded and remain protected by the intent ledger. */
  restore(checkpoint: TreeRunnerCheckpoint): void {
    validateRunnerCheckpoint(checkpoint, this.tree)
    for (const item of checkpoint.blackboard) this.blackboard.set(item.key, structuredClone(item.value))
    this.states.clear()
    this.cooldowns.clear()
    for (const item of checkpoint.states) {
      if (item.state.kind === 'priority') {
        this.states.set(item.path, { kind: 'priority', failed: item.state.failed, tasks: new Map(item.state.tasks.map(task => [task.index, task.phase])) })
      } else if (item.state.kind === 'parallel') this.states.set(item.path, { kind: 'parallel', results: [...item.state.results] })
      else if (item.state.kind === 'index') this.states.set(item.path, { kind: 'index', index: item.state.index })
      else if (item.state.kind === 'resolved') this.states.set(item.path, { kind: 'resolved', status: structuredClone(item.state.status) })
      else this.states.set(item.path, { kind: 'wait', sinceCursor: item.state.sinceCursor, deadline: item.state.deadline })
    }
    for (const item of checkpoint.cooldowns) this.cooldowns.set(item.path, item.readyAt)
  }

  /** Evaluate the tree once from the root. */
  tick(): TickResult {
    this.wakeAt = undefined
    this.visited = 0
    const status = this.evaluate(this.tree.root, ROOT_PATH)
    if (status !== 'running') this.clearSubtree(ROOT_PATH)
    return { status, visited: this.visited, ...(this.wakeAt === undefined ? {} : { wakeAt: this.wakeAt }) }
  }

  /**
   * Swap in an edited tree. Running node state and cooldowns are discarded because node paths may have changed;
   * commands already sent stay tracked by the intent ledger.
   */
  replaceTree(tree: TreeDefinition): void {
    this.tree = tree
    this.clearSubtree(ROOT_PATH)
    this.cooldowns.clear()
  }

  private evaluate(node: NodeDefinition, path: string): NodeStatus {
    this.visited += 1
    switch (node.type) {
      case 'sequence':
        return this.evaluateOrdered(node.children, path, 'failure')
      case 'selector':
        return this.evaluateOrdered(node.children, path, 'success')
      case 'parallel':
        return this.evaluateParallel(node.children, node.successThreshold, path)
      case 'priority':
        return this.evaluatePriority(node, path)
      case 'task':
        return this.evaluate(node.child, childPath(path, 0))
      case 'inverter': {
        const status = this.evaluate(node.child, childPath(path, 0))
        return status === 'running' ? status : status === 'success' ? 'failure' : 'success'
      }
      case 'cooldown': {
        const readyAt = this.cooldowns.get(path)
        const now = this.host.now()
        if (readyAt !== undefined && now < readyAt) {
          this.noteWake(readyAt)
          return 'failure'
        }
        const status = this.evaluate(node.child, childPath(path, 0))
        if (status === 'success') {
          // Report the cooldown that starts now: a scheduler that sleeps until `wakeAt` would otherwise miss its end.
          this.cooldowns.set(path, now + node.ms)
          this.noteWake(now + node.ms)
        }
        return status
      }
      case 'schedule': {
        const now = this.host.now()
        this.noteWake(nextWindowBoundary(now, node.windows, node.utcOffsetMinutes))
        if (isWithinWindows(now, node.windows, node.utcOffsetMinutes)) return this.evaluate(node.child, childPath(path, 0))
        this.clearSubtree(childPath(path, 0))
        return 'failure'
      }
      case 'condition':
        return this.evaluateCondition(node.check, node.args ?? {}, node, path)
      case 'action':
        return this.evaluateHandle(node, path, node.store, () => this.host.startAction(node.action, this.resolveArgs(node.args ?? {}), path))
      case 'decision':
        return this.evaluateHandle(node, path, node.store, () =>
          this.host.startDecision({ purpose: node.purpose, tools: node.tools, maxProposals: node.maxProposals, timeoutMs: node.timeoutMs }, path),
        )
      case 'wait-event':
        return this.evaluateWait(node.eventType, node.timeoutMs, node, path)
      case 'set':
        this.blackboard.set(node.key, structuredClone(node.value))
        return 'success'
    }
  }

  private evaluateOrdered(children: readonly NodeDefinition[], path: string, stopOn: 'success' | 'failure'): NodeStatus {
    const state = this.states.get(path)
    const start = state?.kind === 'index' ? state.index : 0
    for (let index = start; index < children.length; index += 1) {
      const status = this.evaluate(children[index] as NodeDefinition, childPath(path, index))
      if (status === 'running') {
        this.states.set(path, { kind: 'index', index })
        return 'running'
      }
      if (status === stopOn) {
        this.clearSubtree(path)
        return stopOn
      }
    }
    this.clearSubtree(path)
    return stopOn === 'failure' ? 'success' : 'failure'
  }

  private evaluateParallel(children: readonly NodeDefinition[], threshold: number, path: string): NodeStatus {
    const state = this.states.get(path)
    const results = state?.kind === 'parallel' ? [...state.results] : children.map(() => undefined)
    children.forEach((child, index) => {
      if (results[index] === undefined || results[index] === 'running') results[index] = this.evaluate(child, childPath(path, index))
    })
    const successes = results.filter((status) => status === 'success').length
    const failures = results.filter((status) => status === 'failure').length
    if (successes >= threshold || failures > children.length - threshold) {
      this.clearSubtree(path)
      return successes >= threshold ? 'success' : 'failure'
    }
    this.states.set(path, { kind: 'parallel', results })
    return 'running'
  }

  private evaluatePriority(node: PriorityNode, path: string): NodeStatus {
    const previous = this.states.get(path)
    const state: PriorityState = previous?.kind === 'priority' ? previous : { kind: 'priority', tasks: new Map(), failed: false }
    const limit = node.maxConcurrent ?? 1
    // Take one admission snapshot before any candidate can mutate the blackboard.
    const candidates = node.children.map((task, index) => {
      const phase = state.tasks.get(index)
      const running = phase === 'running'
      const suspended = phase === 'suspended'
      return { task, index, path: childPath(path, index), running, suspended, protected: running && task.interruptible === false }
    }).filter(candidate => {
      if (candidate.running || candidate.suspended) return true
      for (const guard of candidate.task.when ?? []) {
        const result = this.testCondition(guard.check, guard.args ?? {})
        if (result !== true) {
          if (typeof result === 'string') this.finishLeaf({ type: 'condition', ...guard }, candidate.path, 'failure', result)
          state.tasks.delete(candidate.index)
          return false
        }
      }
      // A completed task is rearmed only by a falling edge or a new scheduling cycle.
      return !state.tasks.has(candidate.index)
    }).sort((left, right) =>
      Number(right.protected) - Number(left.protected) || right.task.priority - left.task.priority ||
      Number(right.running) - Number(left.running) || Number(right.suspended) - Number(left.suspended) || left.index - right.index,
    )

    // Release unsent work before the winning tasks compete for the same resources.
    for (const candidate of candidates.slice(limit)) {
      if (!candidate.running) continue
      this.suspendSubtree(candidate.path)
      state.tasks.set(candidate.index, 'suspended')
      this.host.onTask?.(candidate.path, candidate.task, 'suspended')
    }
    let running = 0
    for (const candidate of candidates.slice(0, limit)) {
      const { task, index } = candidate
      if (!candidate.running) this.host.onTask?.(candidate.path, task, candidate.suspended ? 'resumed' : 'started')
      const status = this.evaluate(task, candidate.path)
      if (status === 'running') {
        state.tasks.set(index, 'running')
        running += 1
      } else {
        state.tasks.set(index, 'finished')
        if (status === 'failure') state.failed = true
        this.host.onTask?.(candidate.path, task, status)
      }
    }
    const waiting = candidates.length > limit
    if (waiting && running < limit) this.noteWake(this.host.now())
    if (running > 0 || waiting) {
      this.states.set(path, state)
      return 'running'
    }
    this.clearSubtree(path)
    return state.failed || (previous === undefined && candidates.length === 0) ? 'failure' : 'success'
  }

  private testCondition(check: string, args: JsonObject): boolean | string {
    const predicate = this.conditions.get(check)
    if (predicate === undefined) return `unknown condition ${check}`
    try {
      return predicate({ args, blackboard: this.blackboard, now: this.host.now() })
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
  }

  private evaluateCondition(check: string, args: JsonObject, node: NodeDefinition, path: string): NodeStatus {
    const result = this.testCondition(check, args)
    return this.finishLeaf(node, path, result === true ? 'success' : 'failure', typeof result === 'string' ? result : undefined)
  }

  private evaluateHandle(node: NodeDefinition, path: string, store: string | undefined, start: () => string): NodeStatus {
    let state = this.states.get(path)
    let status: HandleStatus
    if (state?.kind === 'resolved') {
      status = state.status
    } else {
      if (state?.kind !== 'handle') {
        try {
          state = { kind: 'handle', handle: start() }
        } catch (error) {
          return this.finishLeaf(node, path, 'failure', error instanceof Error ? error.message : String(error))
        }
        this.states.set(path, state)
      }
      status = this.host.handleStatus(state.handle)
      if (status.state === 'running') return 'running'
    }
    this.states.delete(path)
    if (status.state === 'failed') return this.finishLeaf(node, path, 'failure', status.reason)
    if (store !== undefined) this.blackboard.set(store, status.output ?? null)
    return this.finishLeaf(node, path, 'success')
  }

  private evaluateWait(eventType: string, timeoutMs: number, node: NodeDefinition, path: string): NodeStatus {
    let state = this.states.get(path)
    if (state?.kind !== 'wait') {
      state = { kind: 'wait', sinceCursor: this.host.currentCursor(), deadline: this.host.now() + timeoutMs }
      this.states.set(path, state)
    }
    if (this.host.countEventsAfter(state.sinceCursor, eventType) > 0) {
      this.states.delete(path)
      return this.finishLeaf(node, path, 'success')
    }
    if (this.host.now() >= state.deadline) {
      this.states.delete(path)
      return this.finishLeaf(node, path, 'failure', `no ${eventType} event before timeout`)
    }
    this.noteWake(state.deadline)
    return 'running'
  }

  private finishLeaf(node: NodeDefinition, path: string, status: 'success' | 'failure', reason?: string): NodeStatus {
    this.onLeaf?.({ path, node, status, ...(reason === undefined ? {} : { reason }) })
    return status
  }

  private resolveArgs(args: JsonObject): JsonObject {
    const resolve = (value: JsonValue): JsonValue => {
      if (Array.isArray(value)) return value.map(resolve)
      if (!isJsonObject(value)) return value
      const reference = value[BLACKBOARD_REFERENCE]
      if (typeof reference === 'string' && Object.keys(value).length === 1) {
        const stored = this.blackboard.get(reference)
        if (stored === undefined) throw new GameAgentError(`blackboard key ${reference} is not set`, 'MISSING_BLACKBOARD_KEY')
        return structuredClone(stored)
      }
      const result: JsonObject = {}
      for (const [key, item] of Object.entries(value)) result[key] = resolve(item)
      return result
    }
    return resolve(args) as JsonObject
  }

  private suspendSubtree(path: string): void {
    for (const [key, state] of this.states) {
      if (state.kind !== 'handle' || !key.startsWith(`${path}/`)) continue
      if (this.host.interruptHandle?.(state.handle, 'suspend') === 'restart') this.states.delete(key)
    }
  }

  private clearSubtree(path: string): void {
    for (const [key, state] of this.states) {
      if (key !== path && !key.startsWith(`${path}/`)) continue
      if (state.kind === 'handle') this.host.interruptHandle?.(state.handle, 'discard')
      this.states.delete(key)
    }
  }

  private noteWake(at: number): void {
    if (this.wakeAt === undefined || at < this.wakeAt) this.wakeAt = at
  }
}

function validateRunnerCheckpoint(checkpoint: TreeRunnerCheckpoint, tree: TreeDefinition): void {
  if (!checkpoint || checkpoint.format !== RUNNER_STATE_FORMAT || checkpoint.treeId !== tree.id || checkpoint.treeVersion !== tree.version ||
      checkpoint.treeSignature !== treeRunnerSignature(tree)) {
    throw new TypeError('Incompatible behavior tree checkpoint')
  }
  if (!Array.isArray(checkpoint.blackboard) || !Array.isArray(checkpoint.states) || !Array.isArray(checkpoint.cooldowns)) {
    throw new TypeError('Invalid behavior tree checkpoint')
  }
  const keys = new Set<string>()
  for (const item of checkpoint.blackboard) {
    if (!item || typeof item.key !== 'string' || !item.key || keys.has(item.key) || !isJsonValue(item.value)) throw new TypeError('Invalid behavior tree blackboard checkpoint')
    keys.add(item.key)
  }
  const paths = new Set<string>()
  for (const item of checkpoint.states) {
    if (!item || typeof item.path !== 'string' || !item.path || paths.has(item.path)) throw new TypeError('Invalid behavior tree state checkpoint')
    paths.add(item.path)
    const state = item.state
    if (!state || !['index', 'parallel', 'priority', 'wait', 'resolved'].includes(state.kind)) throw new TypeError('Invalid behavior tree node state checkpoint')
    if (state.kind === 'index' && (!Number.isSafeInteger(state.index) || state.index < 0)) throw new TypeError('Invalid behavior tree index checkpoint')
    if (state.kind === 'parallel' && (!Array.isArray(state.results) || state.results.some((result: NodeStatus | undefined) => result !== undefined && result !== 'running' && result !== 'success' && result !== 'failure'))) throw new TypeError('Invalid behavior tree parallel checkpoint')
    if (state.kind === 'priority' && (!Array.isArray(state.tasks) || typeof state.failed !== 'boolean')) throw new TypeError('Invalid behavior tree priority checkpoint')
    if (state.kind === 'priority') {
      const indices = new Set<number>()
      for (const task of state.tasks) {
        if (!task || !Number.isSafeInteger(task.index) || task.index < 0 || indices.has(task.index) || !['running', 'suspended', 'finished'].includes(task.phase)) throw new TypeError('Invalid behavior tree task checkpoint')
        indices.add(task.index)
      }
    }
    if (state.kind === 'resolved') {
      const status = state.status
      if (!status || (status.state === 'succeeded' && status.output !== undefined && !isJsonValue(status.output)) ||
          (status.state === 'failed' && typeof status.reason !== 'string') || (status.state !== 'succeeded' && status.state !== 'failed')) {
        throw new TypeError('Invalid behavior tree resolved checkpoint')
      }
    }
    if (state.kind === 'wait' && (!Number.isFinite(state.sinceCursor) || !Number.isFinite(state.deadline))) throw new TypeError('Invalid behavior tree wait checkpoint')
  }
  const cooldownPaths = new Set<string>()
  for (const item of checkpoint.cooldowns) {
    if (!item || typeof item.path !== 'string' || !item.path || cooldownPaths.has(item.path) || !Number.isFinite(item.readyAt)) throw new TypeError('Invalid behavior tree cooldown checkpoint')
    cooldownPaths.add(item.path)
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(isJsonValue)
  return isJsonObject(value) && Object.values(value).every(isJsonValue)
}
