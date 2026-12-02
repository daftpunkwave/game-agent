/** Factory for the persisted browser-wide trajectory duration display preference shared across session views. */
import {
  createSnapshotStore, type SnapshotStore,
} from '@game-agent/client-store'

/**
 * Create the browser-wide trajectory duration preference source.
 * @returns a persisted source shared by every session view in one plugin lifecycle.
 */
export function createTrajectoryDurationStore(): SnapshotStore<boolean> {
  return createSnapshotStore(false, {
    persist: { name: 'gameAgent.trajectory.duration' },
  })
}
