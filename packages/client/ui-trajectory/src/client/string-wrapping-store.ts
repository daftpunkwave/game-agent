/** Factory for the persisted browser-wide default controlling wrapping of expanded JSON strings in the trajectory view. */
import {
  createSnapshotStore, type SnapshotStore,
} from '@game-agent/client-store'

/**
 * Create the browser-wide default for expanded JSON strings.
 * @returns A persisted preference sampled only when a string is expanded.
 */
export function createTrajectoryStringWrappingStore(): SnapshotStore<boolean> {
  return createSnapshotStore(false, {
    persist: { name: 'gameAgent.trajectory.jsonStringWrapping' },
  })
}
