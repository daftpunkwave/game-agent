/**
 * Responsibilities: Apply operator commands to a fleet document: batch creation, release, pause and resume, takeover leases, spending limits, template publishing, and rollout.
 * Contracts: Every mutating command appends an audit entry; template versions are immutable once published; staged rollout selects agents by a stable hash of their id.
 * Constraints: Pure with respect to I/O; time and ids are injected. Persistence is handled by `storage.ts`.
 */
import { isWithinWindows, validateTreeDefinition, type TreeDefinition } from '@game-agent/behavior-tree'
import type { JsonObject } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import type { Clock, IdSource } from '@game-agent/ports'
import type { AgentLifecycle, AgentProfile, FleetDocument, RolloutPolicy, TreeTemplateRecord } from './model.ts'

/** Parameters for creating agents; one spec may create many agents. */
export type AgentSpec = Omit<AgentProfile, 'agentId' | 'displayName' | 'status' | 'takeover' | 'createdAt' | 'updatedAt'> & {
  readonly namePrefix: string
}

/** Filter for {@link Fleet.list}. */
export interface AgentFilter {
  readonly region?: string
  readonly server?: string
  readonly status?: AgentLifecycle
}

/** A live authorization for one profile. Only active profiles authorize an executable tree. */
export interface FleetControl {
  readonly agentId: string
  readonly account: string
  readonly revision: number
  readonly status: AgentLifecycle
  readonly treeVersion: number
  readonly tree?: TreeDefinition
  readonly profile: AgentProfile['persona']
  readonly spending: AgentProfile['spending']
  readonly takeover?: NonNullable<AgentProfile['takeover']>
  readonly utcOffsetMinutes: number
  current(): boolean
  activeNow(): boolean
}

/** FNV-1a hash mapped to 0..99, stable across processes. */
export function rolloutBucket(agentId: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < agentId.length; index += 1) {
    hash ^= agentId.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash % 100
}

/** Operator-facing fleet model. */
export class Fleet {
  readonly document: FleetDocument
  private readonly clock: Clock
  private readonly ids: IdSource

  constructor(document: FleetDocument, clock: Clock, ids: IdSource) {
    this.document = document
    this.clock = clock
    this.ids = ids
  }

  /** Agents matching the filter. */
  list(filter: AgentFilter = {}): AgentProfile[] {
    return this.document.agents.filter(
      (agent) =>
        (filter.region === undefined || agent.realm.region === filter.region) &&
        (filter.server === undefined || agent.realm.server === filter.server) &&
        (filter.status === undefined || agent.status === filter.status),
    )
  }

  /** Look up one agent. */
  get(agentId: string): AgentProfile | undefined {
    return this.document.agents.find((agent) => agent.agentId === agentId)
  }

  /**
   * Create `count` agents from one spec.
   * @throws GameAgentError `UNKNOWN_TEMPLATE` when the pinned template version is not published.
   */
  create(spec: AgentSpec, count: number, operator: string): AgentProfile[] {
    if (!Number.isInteger(count) || count < 1) throw new GameAgentError('count must be a positive integer', 'INVALID_COUNT')
    if (this.template(spec.tree.templateId, spec.tree.version) === undefined) {
      throw new GameAgentError(`Template ${spec.tree.templateId}@${spec.tree.version} is not published`, 'UNKNOWN_TEMPLATE')
    }
    const now = this.clock.now()
    const { namePrefix, ...profile } = spec
    const created: AgentProfile[] = []
    for (let index = 0; index < count; index += 1) {
      const agentId = this.ids.next('agent')
      created.push({ ...profile, agentId, displayName: count === 1 ? namePrefix : `${namePrefix}-${index + 1}`, status: 'active', createdAt: now, updatedAt: now })
    }
    this.document.agents.push(...created)
    this.audit(operator, 'create', created.map((agent) => agent.agentId), { template: `${spec.tree.templateId}@${spec.tree.version}`, count })
    return created
  }

  /** Stop managing agents; their accounts return to ordinary player control. The profile is kept for audit. */
  release(agentIds: readonly string[], operator: string): AgentProfile[] {
    return this.update(agentIds, operator, 'release', {}, (agent) => {
      const { takeover: _takeover, ...rest } = agent
      return { ...rest, status: 'released' }
    })
  }

  /** Pause or resume agents. */
  setActive(agentIds: readonly string[], active: boolean, operator: string): AgentProfile[] {
    return this.update(agentIds, operator, active ? 'resume' : 'pause', {}, (agent) => {
      if (agent.status === 'released' || agent.status === 'takeover') {
        throw new GameAgentError(`Agent ${agent.agentId} is ${agent.status} and cannot be ${active ? 'resumed' : 'paused'}`, 'INVALID_LIFECYCLE')
      }
      return { ...agent, status: active ? 'active' : 'paused' }
    })
  }

  /** Hand an agent's account to a human operator; the runtime must stop acting until the lease ends. */
  beginTakeover(agentId: string, operator: string, leaseMs = 10 * 60_000): AgentProfile {
    if (!operator.trim()) throw new GameAgentError('A takeover requires an operator', 'INVALID_OPERATOR')
    if (!Number.isFinite(leaseMs) || leaseMs <= 0) throw new GameAgentError('A takeover lease must be positive', 'INVALID_TAKEOVER_LEASE')
    const [agent] = this.update([agentId], operator, 'takeover.begin', {}, (current) => {
      if (current.status === 'released' || current.status === 'takeover') throw new GameAgentError(`Agent ${agentId} is ${current.status}`, 'INVALID_LIFECYCLE')
      const since = this.clock.now()
      return { ...current, status: 'takeover', takeover: { operator, since, leaseId: this.ids.next('takeover'), expiresAt: since + leaseMs } }
    })
    return agent as AgentProfile
  }

  /** Return an agent to automated control; the runtime must re-read the game state before acting. */
  endTakeover(agentId: string, operator: string, leaseId?: string): AgentProfile {
    const [agent] = this.update([agentId], operator, 'takeover.end', {}, (current) => {
      if (current.status !== 'takeover') throw new GameAgentError(`Agent ${agentId} is not under takeover`, 'INVALID_LIFECYCLE')
      if (current.takeover?.operator !== operator) throw new GameAgentError(`Only the takeover holder can return agent ${agentId}`, 'INVALID_OPERATOR')
      if (leaseId !== undefined && current.takeover.leaseId !== leaseId) throw new GameAgentError(`Stale takeover lease for ${agentId}`, 'STALE_TAKEOVER')
      const { takeover: _takeover, ...rest } = current
      return { ...rest, status: 'active' }
    })
    return agent as AgentProfile
  }

  /** Extend an external takeover lease without changing its fencing identity. */
  renewTakeover(agentId: string, operator: string, leaseId: string, leaseMs = 10 * 60_000): AgentProfile {
    if (!operator.trim() || !leaseId.trim() || !Number.isFinite(leaseMs) || leaseMs <= 0) throw new GameAgentError('Invalid takeover renewal', 'INVALID_TAKEOVER_LEASE')
    const [agent] = this.update([agentId], operator, 'takeover.renew', {}, (current) => {
      if (current.status !== 'takeover' || current.takeover?.operator !== operator || current.takeover.leaseId !== leaseId) throw new GameAgentError(`Stale takeover lease for ${agentId}`, 'STALE_TAKEOVER')
      return { ...current, takeover: { ...current.takeover, expiresAt: this.clock.now() + leaseMs } }
    })
    return agent as AgentProfile
  }

  /** Change spending limits. */
  adjustSpending(agentIds: readonly string[], limits: { readonly dailyLimit?: number; readonly totalLimit?: number }, operator: string): AgentProfile[] {
    for (const value of [limits.dailyLimit, limits.totalLimit]) {
      if (value !== undefined && (!Number.isFinite(value) || value < 0)) throw new GameAgentError('spending limits must be non-negative numbers', 'INVALID_LIMIT')
    }
    return this.update(agentIds, operator, 'spending.adjust', { ...limits }, (agent) => ({ ...agent, spending: { ...agent.spending, ...limits } }))
  }

  /**
   * Publish a validated tree version.
   * @throws GameAgentError `INVALID_TREE` or `VERSION_EXISTS`.
   */
  publishTemplate(definition: unknown, operator: string): TreeTemplateRecord {
    const validation = validateTreeDefinition(definition)
    if (!validation.ok) {
      throw new GameAgentError(`Tree is invalid: ${validation.problems.map((problem) => `${problem.path} ${problem.message}`).join('; ')}`, 'INVALID_TREE')
    }
    const tree: TreeDefinition = validation.tree
    if (this.template(tree.id, tree.version) !== undefined) throw new GameAgentError(`Template ${tree.id}@${tree.version} already exists`, 'VERSION_EXISTS')
    const record: TreeTemplateRecord = { templateId: tree.id, version: tree.version, publishedAt: this.clock.now(), publishedBy: operator, definition: tree }
    this.document.templates.push(record)
    this.audit(operator, 'template.publish', [], { template: `${tree.id}@${tree.version}` })
    return record
  }

  /** Look up a published template version. */
  template(templateId: string, version: number): TreeTemplateRecord | undefined {
    return this.document.templates.find((record) => record.templateId === templateId && record.version === version)
  }

  /** Change how agents on a template move to newer versions. */
  setRollout(templateId: string, policy: RolloutPolicy, operator: string): void {
    if (policy.kind === 'staged') {
      if (this.template(templateId, policy.targetVersion) === undefined) throw new GameAgentError(`Template ${templateId}@${policy.targetVersion} is not published`, 'UNKNOWN_TEMPLATE')
      if (!Number.isInteger(policy.percent) || policy.percent < 0 || policy.percent > 100) throw new GameAgentError('percent must be an integer between 0 and 100', 'INVALID_ROLLOUT')
    }
    this.document.rollouts[templateId] = { ...policy }
    this.audit(operator, 'template.rollout', [], { templateId, ...policy })
  }

  /** Tree version an agent should run under the current rollout policy. */
  effectiveTreeVersion(agent: AgentProfile): number {
    const policy = this.document.rollouts[agent.tree.templateId]
    if (policy?.kind === 'staged' && policy.targetVersion > agent.tree.version && rolloutBucket(agent.agentId) < policy.percent) return policy.targetVersion
    return agent.tree.version
  }

  /** Resolve the published tree and revoke this grant on a profile or rollout change, even within the same clock tick. */
  control(agentId: string): FleetControl {
    const position = this.document.agents.findIndex(entry => entry.agentId === agentId)
    const agent = this.document.agents[position]
    if (agent === undefined) throw new GameAgentError(`Unknown agent: ${agentId}`, 'UNKNOWN_AGENT')
    const { account, status, spending, schedule, tree: { templateId } } = agent
    if (this.document.agents.some((entry, index) => index !== position && entry.agentId === agentId) ||
        !['active', 'paused', 'takeover', 'released'].includes(status) ||
        (status === 'takeover' ? !agent.takeover?.operator?.trim() : agent.takeover !== undefined)) {
      throw new GameAgentError(`Invalid ownership for ${agentId}`, 'INVALID_LIFECYCLE')
    }
    const rollout = this.document.rollouts[templateId]
    const treeVersion = this.effectiveTreeVersion(agent)
    const revision = this.document.audit.findLastIndex(entry =>
      entry.agentIds.includes(agentId) || (entry.action === 'template.rollout' && entry.detail['templateId'] === templateId),
    ) + 1
    // A damaged template must not prevent an operator from stopping its agent.
    let tree: TreeDefinition | undefined
    if (status === 'active') {
      if (!account.trim()) throw new GameAgentError(`Invalid ownership for ${agentId}`, 'INVALID_LIFECYCLE')
      if (!spending.currency.trim() || ![spending.dailyLimit, spending.totalLimit].every(limit => Number.isFinite(limit) && limit >= 0)) {
        throw new GameAgentError('Invalid profile spending limits', 'INVALID_LIMIT')
      }
      const definition = this.template(templateId, treeVersion)?.definition
      if (definition?.id !== templateId || definition.version !== treeVersion) {
        throw new GameAgentError(`Template ${templateId}@${treeVersion} is not published`, 'UNKNOWN_TEMPLATE')
      }
      const validation = validateTreeDefinition({ ...definition, root: { ...schedule, type: 'schedule', child: definition.root } })
      if (!validation.ok) throw new GameAgentError(`Invalid scheduled tree for ${agentId}`, 'INVALID_TREE')
      tree = validation.tree
    }
    return {
      agentId, account, revision, status, treeVersion, profile: agent.persona, spending,
      ...(agent.takeover === undefined ? {} : { takeover: structuredClone(agent.takeover) }),
      utcOffsetMinutes: schedule.utcOffsetMinutes,
      ...(tree === undefined ? {} : { tree }),
      current: () => this.document.agents[position] === agent && this.document.rollouts[templateId] === rollout,
      activeNow: () => status === 'active' && isWithinWindows(this.clock.now(), schedule.windows, schedule.utcOffsetMinutes),
    }
  }

  private update(
    agentIds: readonly string[],
    operator: string,
    action: string,
    detail: JsonObject,
    change: (agent: AgentProfile) => AgentProfile,
  ): AgentProfile[] {
    const wanted = new Set(agentIds)
    const missing = agentIds.filter((agentId) => this.get(agentId) === undefined)
    if (missing.length > 0) throw new GameAgentError(`Unknown agents: ${missing.join(', ')}`, 'UNKNOWN_AGENT')
    const now = this.clock.now()
    const replacements = new Map<number, AgentProfile>()
    this.document.agents.forEach((agent, index) => {
      if (wanted.has(agent.agentId)) replacements.set(index, { ...change(agent), updatedAt: now })
    })
    // Validate the entire batch before revoking any live authorization.
    for (const [index, next] of replacements) this.document.agents[index] = next
    this.audit(operator, action, agentIds, detail)
    return [...replacements.values()]
  }

  private audit(operator: string, action: string, agentIds: readonly string[], detail: JsonObject): void {
    this.document.audit.push({ at: this.clock.now(), operator, action, agentIds: [...agentIds], detail })
  }
}
