/** Conversation plugin configuration shared by the Host and Client faces; types only. */
import type { Volatile } from '@game-agent/kernel'
import type { BusyEnterBehavior } from './submission-settings.ts'

/** Live preferences; the browser receives every field through its synced Config. */
export interface ConversationConfig {
  /** Enter key behavior while a turn is running. */
  busyEnter: Volatile<BusyEnterBehavior>
  /** Maximum generic-file uploads allowed to run concurrently in browser Workers. */
  maxConcurrentFileUploads: Volatile<number>
  /** Publish the start pages in the global sidebar. */
  showStartPages?: Volatile<boolean>
}
