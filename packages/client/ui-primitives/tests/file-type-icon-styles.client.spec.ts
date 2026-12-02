/** FileTypeIcon's default per-category palette as CSS text. */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { CodeFileType, FileType } from '@game-agent/client-ui-primitives'

const css = readFileSync(fileURLToPath(new URL('../src/FileTypeIcon.module.css', import.meta.url)), 'utf8')

type TraditionalFileType = Exclude<FileType, CodeFileType>

const TYPE_COLORS: Readonly<Record<TraditionalFileType, string>> = {
  code: 'var(--ui-static-brand-500)',
  excel: 'var(--ui-static-green-500)',
  folder: 'var(--ui-static-amber-400)',
  html: 'var(--ui-static-brand-500)',
  image: 'var(--game-agent-file-type-violet)',
  markdown: 'var(--ui-static-brand-500)',
  other: 'var(--ui-static-neutral-bluish-300)',
  pdf: 'var(--ui-static-red-600)',
  ppt: 'var(--ui-static-amber-500)',
  video: 'var(--game-agent-file-type-violet)',
  word: 'var(--ui-static-brand-450)',
}

describe('FileTypeIcon.module.css', () => {
  it.each(Object.entries(TYPE_COLORS) as [TraditionalFileType, string][])(
    '%s has its own default color',
    (type, color) => {
      const rule = css.match(new RegExp(`\\.${type}\\s*\\{([^}]*)\\}`))?.[1]
      expect(rule).toContain(`--game-agent-file-type-default-color: ${color}`)
    },
  )

  it('keeps one caller override and the supplied violet in named variables', () => {
    expect(css).toContain('color: var(--game-agent-file-type-icon-color, var(--game-agent-file-type-default-color))')
    expect(css).toContain('--game-agent-file-type-violet: rgb(139, 118, 246)')
  })
})
