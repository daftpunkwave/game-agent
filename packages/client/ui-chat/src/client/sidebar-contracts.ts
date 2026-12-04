/**
 * Optional Sidebar browser navigation that falls back to a new window when no browser type is mounted.
 * File navigation and compaction summaries are declared by the document-preview package.
 */
import type {} from '@game-agent/client-ui-sidebar-documentpreview/client'

declare module '@game-agent/client-ui-sidebar-right/client' {
  interface SidebarRightTabParamsMap {
    /** The page the Sidebar browser opens. */
    browser: { readonly url?: string }
  }
}

export {}
