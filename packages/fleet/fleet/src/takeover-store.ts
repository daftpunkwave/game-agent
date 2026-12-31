/**
 * Responsibilities: Persist external takeover command records for recovery across host restarts.
 * Contracts: Records are atomically upserted by intent identity under one file lock and retain the lease identity and original intent.
 * Constraints: The store does not send commands, authenticate operators, or interpret game actions. Shared filesystems must provide atomic exclusive create, and remote lock cleanup requires explicit operator proof.
 */
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { clearFileLock, inspectFileLock, withFileLock, writeFileAtomic, type FileLockCleanupResult, type FileLockInspection } from '@game-agent/atomic-write'
import { TAKEOVER_COMMAND_FORMAT, type TakeoverCommandRecord, type TakeoverCommandStore } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'

/** Durable document containing records for every managed agent. */
export interface TakeoverCommandDocument {
  readonly format: typeof TAKEOVER_COMMAND_FORMAT
  agents: Record<string, TakeoverCommandRecord[]>
}

/** Create an empty takeover command document. */
export function emptyTakeoverCommandDocument(): TakeoverCommandDocument {
  return { format: TAKEOVER_COMMAND_FORMAT, agents: {} }
}

const TAKEOVER_STATE_PRIORITY: Readonly<Record<TakeoverCommandRecord['state'], number>> = {
  pending: 1,
  failed: 1,
  accepted: 2,
  unknown: 3,
  succeeded: 4,
  rejected: 4,
}

function terminal(record: TakeoverCommandRecord): boolean {
  return record.state === 'succeeded' || record.state === 'rejected'
}

/** Choose the record that represents the furthest safe state for one intent. */
function newerRecord(current: TakeoverCommandRecord, incoming: TakeoverCommandRecord): TakeoverCommandRecord {
  if (terminal(current) && !terminal(incoming)) return current
  if (!terminal(current) && terminal(incoming)) return incoming
  if (incoming.updatedAt !== current.updatedAt) return incoming.updatedAt > current.updatedAt ? incoming : current
  return TAKEOVER_STATE_PRIORITY[incoming.state] > TAKEOVER_STATE_PRIORITY[current.state] ? incoming : current
}

/** Preserve records written by another host while upserting this host's snapshot. */
function mergeTakeoverRecords(current: readonly TakeoverCommandRecord[], incoming: readonly TakeoverCommandRecord[]): TakeoverCommandRecord[] {
  const records = new Map<string, TakeoverCommandRecord>()
  for (const record of current) records.set(record.intent.intentId, structuredClone(record))
  for (const record of incoming) {
    const previous = records.get(record.intent.intentId)
    records.set(record.intent.intentId, previous === undefined ? structuredClone(record) : structuredClone(newerRecord(previous, record)))
  }
  return [...records.values()].sort((left, right) => left.intent.intentId.localeCompare(right.intent.intentId))
}

function invalid(): GameAgentError {
  return new GameAgentError(`Invalid ${TAKEOVER_COMMAND_FORMAT} document`, 'INVALID_TAKEOVER_FILE')
}

function validRecord(record: unknown, agentId: string): record is TakeoverCommandRecord {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return false
  const value = record as Partial<TakeoverCommandRecord>
  return value.format === TAKEOVER_COMMAND_FORMAT && value.agentId === agentId && typeof value.account === 'string' && typeof value.leaseId === 'string' &&
    value.intent !== undefined && typeof value.intent === 'object' && !Array.isArray(value.intent) && typeof value.intent.intentId === 'string' &&
    value.intent.agentId === agentId && typeof value.intent.action === 'string' && typeof value.intent.idempotencyKey === 'string' &&
    ['pending', 'accepted', 'succeeded', 'failed', 'rejected', 'unknown'].includes(value.state ?? '') && Number.isFinite(value.issuedAt) && Number.isFinite(value.updatedAt)
}

/** Read a durable takeover command document, treating a missing file as empty. */
export async function loadTakeoverCommandDocument(path: string): Promise<TakeoverCommandDocument> {
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyTakeoverCommandDocument()
    throw error
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw invalid()
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw invalid()
  const value = parsed as Partial<TakeoverCommandDocument>
  if (value.format !== TAKEOVER_COMMAND_FORMAT || !value.agents || typeof value.agents !== 'object' || Array.isArray(value.agents)) throw invalid()
  for (const [agentId, records] of Object.entries(value.agents)) if (!agentId.trim() || !Array.isArray(records) || records.some(record => !validRecord(record, agentId))) throw invalid()
  return structuredClone({ format: TAKEOVER_COMMAND_FORMAT, agents: value.agents }) as TakeoverCommandDocument
}

/** Atomically write a takeover command document. */
export async function saveTakeoverCommandDocument(path: string, document: TakeoverCommandDocument): Promise<void> {
  if (document.format !== TAKEOVER_COMMAND_FORMAT || !document.agents || typeof document.agents !== 'object' || Array.isArray(document.agents)) throw invalid()
  for (const [agentId, records] of Object.entries(document.agents)) if (!agentId.trim() || !Array.isArray(records) || records.some(record => !validRecord(record, agentId))) throw invalid()
  await writeFileAtomic(path, `${JSON.stringify(document, null, 2)}\n`, { mode: 0o600, dirMode: 0o700 })
}

/** File-backed command store for one deployment control plane. */
export class FileTakeoverCommandStore implements TakeoverCommandStore {
  constructor(private readonly path: string, private readonly waitMs = 2_000) {
    if (!Number.isFinite(waitMs) || waitMs < 0) throw new RangeError('waitMs must be non-negative')
  }

  /** Inspect the command journal lock for an operator or recovery service. */
  async inspectLock(): Promise<FileLockInspection> {
    return inspectFileLock(this.path)
  }

  /** Remove exactly the lock record previously inspected by an operator. */
  async clearLock(expectedRecord: string): Promise<FileLockCleanupResult> {
    return clearFileLock(this.path, expectedRecord)
  }

  async load(agentId: string): Promise<readonly TakeoverCommandRecord[]> {
    if (!agentId.trim()) throw new GameAgentError('agentId must be non-empty', 'INVALID_AGENT_ID')
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 })
    return withFileLock(this.path, async () => (await loadTakeoverCommandDocument(this.path)).agents[agentId] ?? [], { waitMs: this.waitMs, crossHost: true })
  }

  async save(agentId: string, records: readonly TakeoverCommandRecord[]): Promise<void> {
    if (!agentId.trim()) throw new GameAgentError('agentId must be non-empty', 'INVALID_AGENT_ID')
    if (!Array.isArray(records) || records.some(record => !validRecord(record, agentId))) throw invalid()
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 })
    await withFileLock(this.path, async () => {
      const document = await loadTakeoverCommandDocument(this.path)
      document.agents[agentId] = mergeTakeoverRecords(document.agents[agentId] ?? [], records)
      await saveTakeoverCommandDocument(this.path, document)
    }, { waitMs: this.waitMs, crossHost: true })
  }
}
