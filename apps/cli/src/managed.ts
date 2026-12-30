/**
 * Responsibilities: Bind one local Fleet profile to a running host and publish observable handoff receipts.
 * Contracts: Only a live account owner may acknowledge a revision. A failed refresh revokes dispatch before draining.
 * Constraints: One filesystem and PID namespace. The deployment authenticates the transport's account reference.
 */
import { createHash } from 'node:crypto'
import { readFile, realpath, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { AgentRuntimeOptions } from '@game-agent/agent-runtime'
import type { FleetAcknowledgement, GameAgentHost } from '@game-agent/app'
import { holdsFileLease, withFileLease, writeFileAtomic, type FileLease } from '@game-agent/atomic-write'
import { Fleet, loadFleetDocument, type FleetControl } from '@game-agent/fleet'
import { systemClock, systemIds } from '@game-agent/ports'
import { CliError } from './io.ts'

/** The file path is resolved relative to the run configuration by the caller. */
export interface ManagedConfig {
  readonly file: string
  readonly account: string
  readonly pollMs?: number
}

interface Receipt {
  readonly pid: number
  readonly accountToken: string
  readonly agentToken: string
  readonly at: number
  readonly expiresAt: number
  readonly applied?: FleetAcknowledgement
  readonly fingerprint?: string
  readonly fault?: string
}

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function receiptPath(file: string, agentId: string): string {
  return `${file}.agent-${digest(agentId)}.json`
}

function accountPath(file: string, account: string): string {
  return `${file}.account-${digest(account)}`
}

/** Both local claims must still name the same writer as the heartbeat. */
function ownsBoth(file: string, account: string, path: string, owner: Pick<Receipt, 'pid' | 'accountToken' | 'agentToken'>): boolean {
  return holdsFileLease(accountPath(file, account), owner.pid, owner.accountToken) &&
    holdsFileLease(path, owner.pid, owner.agentToken)
}

function fingerprint(fleet: Fleet, control: FleetControl): string {
  return digest(JSON.stringify([fleet.get(control.agentId), control.tree, control.treeVersion, control.revision]))
}

/** Check the exact desired revision against the last local writer's liveness and acknowledgement. */
export async function fleetStatus(file: string, fleet: Fleet, agentId: string) {
  file = resolve(file)
  const control = fleet.control(agentId)
  const { account, status, revision, treeVersion } = control
  const desired = { agentId, account, status, revision, treeVersion, ...(control.takeover === undefined ? {} : { takeover: structuredClone(control.takeover) }) }
  const path = receiptPath(file, agentId)
  let record: Receipt
  try {
    record = JSON.parse(await readFile(await realpath(path), 'utf8')) as Receipt // NOSONAR — the fleet CLI intentionally accepts an operator-selected local file.
  } catch (error) {
    const reason = (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unreadable'
    return { desired, confirmed: false, reason }
  }
  if (!record || typeof record !== 'object' || Array.isArray(record)) return { desired, confirmed: false, reason: 'unreadable' }
  const { pid, applied, at, expiresAt } = record
  const report = (reason: string, confirmed = false) => ({ desired, applied, at, confirmed, reason })
  if (record.fault !== undefined) {
    const known = ['stopped', 'fleet.read.failed', 'fleet.apply.failed', 'fleet.recheck.failed', 'fleet.receipt.failed']
    return report(known.includes(record.fault) ? record.fault : 'unreadable')
  }
  if (!applied || applied.agentId !== agentId || applied.account !== account || applied.revision !== revision ||
      applied.status !== status || applied.treeVersion !== treeVersion || applied.connected !== (status === 'active') ||
      record.fingerprint !== fingerprint(fleet, control)) return report('revision-mismatch')
  const now = systemClock.now()
  if (!Number.isSafeInteger(at) || !Number.isSafeInteger(expiresAt) || at > now || expiresAt <= now || expiresAt - at > 180_000) {
    return report('expired')
  }
  if (!Number.isSafeInteger(pid) || pid <= 0 || pid > 0x7fffffff) return report('invalid-owner')
  try {
    if (!ownsBoth(file, account, path, record)) return report('owner-changed')
    process.kill(pid, 0)
  } catch {
    return report('owner-unavailable')
  }
  return report('confirmed', true)
}

/** Own the account and agent until the caller stops monitoring, including inactive periods. */
export async function watchFleet(
  host: GameAgentHost,
  config: ManagedConfig,
  options: Omit<AgentRuntimeOptions, 'tree' | 'profile'>,
) {
  const { account, pollMs = 1000 } = config
  const file = resolve(config.file)
  const { agentId, trace } = options
  if (!Number.isInteger(pollMs) || pollMs < 100 || pollMs > 60_000) throw new CliError('fleet.pollMs must be an integer from 100 to 60000')
  const path = receiptPath(file, agentId)
  const ttl = Math.max(5_000, 3 * pollMs)
  let stopped = false
  let leases: { account: FileLease; agent: FileLease }
  const owner = () => ({ pid: process.pid, accountToken: leases.account.token, agentToken: leases.agent.token })
  const current = () => {
    try {
      return ownsBoth(file, account, path, owner())
    } catch {
      return false
    }
  }
  let admittedUntil = 0
  let runtime: ReturnType<GameAgentHost['get']>
  const disconnect = async () => {
    if (runtime && host.get(agentId) === runtime) await host.stop(agentId)
  }
  let last: { applied: FleetAcknowledgement; fingerprint: string } | undefined
  const publish = (fault?: string) => leases.account.runIfOwned(() => leases.agent.runIfOwned(async () => {
    const at = systemClock.now()
    const record: Receipt = { ...owner(), at, expiresAt: at + ttl, ...last, ...(fault ? { fault } : {}) }
    try {
      await writeFileAtomic(path, JSON.stringify(record), { mode: 0o600, dirMode: 0o700 })
    } catch (error) {
      await rm(path, { force: true })
      throw error
    }
    return record.expiresAt
  }))
  const read = async () => {
    if (!current()) throw new CliError('Fleet ownership lost')
    const fleet = new Fleet(await loadFleetDocument(file), options.clock, systemIds)
    const control = fleet.control(agentId)
    if (control.account !== account) throw new CliError('Fleet account binding mismatch')
    return { control, key: fingerprint(fleet, control) }
  }
  const synchronize = async () => {
    let stage = 'read'
    try {
      const { control, key } = await read()
      if (stopped) return
      const changed = systemClock.now() >= admittedUntil || last?.fingerprint !== key
      if (changed) {
        admittedUntil = 0
        stage = 'apply'
        if (last && last.applied.revision === control.revision && last.fingerprint !== key) {
          throw new CliError('Fleet authorization changed without an audit revision')
        }
        const applied = await host.applyFleet(control, {
          ...options, account,
          canDispatch: () => current() && (options.canDispatch?.() ?? true),
          isActive: () => !stopped && systemClock.now() < admittedUntil && (options.isActive?.() ?? true),
        })
        runtime = host.get(agentId)
        last = { applied, fingerprint: key }
        stage = 'recheck'
        if ((await read()).key !== key) throw new CliError('Fleet authorization changed during handoff')
      }
      if (stopped) return
      stage = 'recheck'
      if (host.get(agentId) !== runtime || (runtime?.status().connected ?? false) !== (control.status === 'active')) {
        throw new CliError('Fleet runtime connection changed')
      }
      stage = 'receipt'
      const expiresAt = await publish()
      if (expiresAt === undefined) throw new CliError('Fleet ownership lost')
      admittedUntil = expiresAt
      if (changed) {
        trace.write({ at: options.clock.now(), agentId, category: 'operator', name: 'fleet.applied', tags: [],
          detail: { revision: control.revision, status: control.status, treeVersion: control.treeVersion } })
        host.wake(agentId)
      }
    } catch (error) {
      admittedUntil = 0
      const fault = `fleet.${stage}.failed`
      trace.write({ at: options.clock.now(), agentId, category: 'fault', name: fault, tags: [], detail: { revision: last?.applied.revision ?? null } })
      try {
        await disconnect()
      } finally {
        if (stage !== 'receipt') await publish(fault)
      }
      throw error
    }
  }
  let pending: Promise<void> | undefined
  const refresh = () => {
    if (stopped) throw new CliError('Fleet monitor has stopped')
    return pending ??= synchronize().finally(() => { pending = undefined })
  }

  const ready = Promise.withResolvers<void>()
  const close = Promise.withResolvers<void>()
  const run = async () => {
    await refresh()
    const timer = setInterval(() => {
      if (pending || stopped) return
      void refresh().catch((error: unknown) => {
        trace.write({ at: options.clock.now(), agentId, category: 'fault', name: 'fleet.refresh.failed', tags: [],
          detail: { code: (error as NodeJS.ErrnoException)?.code ?? 'FLEET_REFRESH_FAILED' } })
      })
    }, pollMs)
    ready.resolve()
    await close.promise
    clearInterval(timer)
    try {
      await pending
    } finally {
      await disconnect()
      await publish('stopped')
    }
  }
  const ownership = withFileLease(accountPath(file, account), accountLease => withFileLease(path, agentLease => {
    leases = { account: accountLease, agent: agentLease }
    return run()
  }))
  try {
    await Promise.race([ready.promise, ownership])
  } catch (error) {
    if (error instanceof CliError) throw error
    throw new CliError(`Could not start fleet monitor for ${agentId}: ${(error as NodeJS.ErrnoException).code ?? 'invalid fleet or unavailable owner'}`)
  }
  return {
    refresh,
    async stop() {
      stopped = true
      close.resolve()
      await ownership
    },
  }
}
