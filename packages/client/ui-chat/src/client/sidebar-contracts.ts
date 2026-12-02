/**
 * Sidebar contract keys that Chat opens but whose owners are not in this repository: the document previewer (the
 * `documentPreviews` service, the `file` resource with a line, and the `compaction-summary` page) and the Sidebar
 * browser (the `browser` page with a URL). Chat only opens them when the owner is mounted: the compaction preview
 * waits for `documentPreviews`, and external links fall back to a new window without a `browser` tab type.
 * Remove a declaration when its owner package arrives; the owner declares it.
 */

declare module '@game-agent/kernel' {
  interface Context {
    /** File-extension renderer registrations of the document previewer; absent in this repository. */
    documentPreviews: unknown
  }
}

declare module '@game-agent/client-ui-sidebar-right/client' {
  interface SidebarRightResourceParamsMap {
    /** Line navigation in a previewed text file. */
    file: { readonly line?: number }
  }

  interface SidebarRightTabParamsMap {
    /** Transient Markdown supplied when a compaction row is opened. */
    'compaction-summary': { readonly summaryMarkdown: string }
    /** The page the Sidebar browser opens. */
    browser: { readonly url?: string }
  }
}

export {}
