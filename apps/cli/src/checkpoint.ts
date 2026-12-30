/**
 * Responsibilities: Keep one CLI game's private recovery state under an exclusive writer lock.
 * Contracts: Bind runtime checkpoints to the agent and a fingerprint of the MCP origin and path.
 * Constraints: One host and PID namespace. Connection settings, URL parameters and credentials stay out of the file.
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { RUNTIME_FORMAT, type CheckpointStore, type RuntimeCheckpoint } from '@game-agent/agent-runtime'
import { withFileLease, writeFileAtomic } from '@game-agent/atomic-write'
import { isJsonObject } from '@game-agent/contracts'
import { CliError } from './io.ts'

function endpointFingerprint(gameUrl: string, account?: string): string {
  let url: URL
  try {
    url = new URL(gameUrl)
  } catch {
    throw new CliError('config: invalid "game.url" for checkpoint')
  }
  return createHash('sha256').update(JSON.stringify([url.origin, url.pathname, account])).digest('hex')
}

async function readCheckpoint(path: string, agentId: string, endpoint: string): Promise<RuntimeCheckpoint | undefined> {
  let content: string
  try {
    content = await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  let record: unknown
  try {
    record = JSON.parse(content)
  } catch {
    throw new CliError('Checkpoint is not valid JSON')
  }
  if (!isJsonObject(record) || record['format'] !== RUNTIME_FORMAT) throw new CliError('Invalid runtime checkpoint format')
  if (record['agentId'] !== agentId || record['endpoint'] !== endpoint) throw new CliError('Checkpoint belongs to a different agent or game endpoint')
  const { endpoint: _endpoint, ...state } = record
  // AgentRuntime validates each component before it can resume dispatch.
  return state as unknown as RuntimeCheckpoint
}

/** Keep the lock from before the first load through the final runtime save. */
export async function withRunCheckpoint<T>(
  path: string,
  agentId: string,
  gameUrl: string,
  run: (store: CheckpointStore) => Promise<T>,
  account?: string,
): Promise<T> {
  const endpoint = endpointFingerprint(gameUrl, account)
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  return withFileLease(path, async lease => {
    let current = await readCheckpoint(path, agentId, endpoint)
    let active = true
    const verify = (id: string) => {
      if (!active || id !== agentId) throw new CliError('Inactive or mismatched checkpoint writer')
    }
    const whileOwned = async <R>(id: string, operation: () => Promise<R>) => {
      verify(id)
      const result = await lease.runIfOwned(async () => {
        verify(id)
        return { value: await operation() }
      })
      if (!result) throw new CliError('Checkpoint ownership lost')
      return result.value
    }
    try {
      return await run({
        async load(id) {
          return whileOwned(id, async () => structuredClone(current))
        },
        async save(id, checkpoint) {
          verify(id)
          if (checkpoint.agentId !== id || checkpoint.format !== RUNTIME_FORMAT) throw new CliError('Invalid checkpoint identity or format')
          const { format, transport, visibility, ledger, quota, inbox, memory, memoryWatermarks, actions, decisions, events, social, goals, resourceRecovery } = checkpoint
          const state: RuntimeCheckpoint = {
            format, agentId, transport, visibility, ledger, quota, inbox, memory, actions, decisions,
            ...(memoryWatermarks === undefined ? {} : { memoryWatermarks }),
            ...(events === undefined ? {} : { events }),
            ...(social === undefined ? {} : { social }),
            ...(goals === undefined ? {} : { goals }),
            ...(resourceRecovery === undefined ? {} : { resourceRecovery }),
          }
          await whileOwned(id, async () => {
            await writeFileAtomic(path, JSON.stringify({ ...state, endpoint }), { mode: 0o600, dirMode: 0o700 })
            current = state
          })
        },
      })
    } finally {
      active = false
    }
  })
}
