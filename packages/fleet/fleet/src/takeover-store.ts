/**
 * Responsibilities: Persist external takeover command records for recovery across host restarts.
 * Contracts: Records are replaced atomically under one file lock and retain the lease identity and original intent.
 * Constraints: The store does not send commands, authenticate operators, or interpret game actions. It is local persistence and needs a shared durable store for multi-host deployments.
 */
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { withFileLock, writeFileAtomic } from '@game-agent/atomic-write'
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

  async load(agentId: string): Promise<readonly TakeoverCommandRecord[]> {
    if (!agentId.trim()) throw new GameAgentError('agentId must be non-empty', 'INVALID_AGENT_ID')
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 })
    return withFileLock(this.path, async () => (await loadTakeoverCommandDocument(this.path)).agents[agentId] ?? [], { waitMs: this.waitMs })
  }

  async save(agentId: string, records: readonly TakeoverCommandRecord[]): Promise<void> {
    if (!agentId.trim()) throw new GameAgentError('agentId must be non-empty', 'INVALID_AGENT_ID')
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 })
    await withFileLock(this.path, async () => {
      const document = await loadTakeoverCommandDocument(this.path)
      document.agents[agentId] = [...structuredClone(records)]
      await saveTakeoverCommandDocument(this.path, document)
    }, { waitMs: this.waitMs })
  }
}
