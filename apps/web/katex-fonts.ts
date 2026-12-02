/**
 * Responsibilities: Keep only the WOFF2 sources of the KaTeX fonts in the Web front end build.
 * Contracts: A Vite transform over the installed KaTeX stylesheet that drops every non-WOFF2 `src` of each
 * `@font-face`, preserving every face and layout rule; other stylesheets are unchanged.
 * Constraints: A face without a WOFF2 source fails the build, so a KaTeX release that drops WOFF2 is noticed.
 */

import { transform } from 'lightningcss'
import type { Plugin } from 'vite'

/**
 * Select WOFF2 before Vite collects KaTeX font assets, preserving every face and layout rule.
 * A face without WOFF2 rejects the build. Other packages' stylesheets are unchanged.
 * @returns Vite stylesheet transform for the installed KaTeX distribution.
 */
export function katexWoff2Fonts(): Plugin {
  return {
    name: 'game-agent-katex-woff2-fonts',
    enforce: 'pre',
    transform(code, id) {
      if (!/\/node_modules\/katex\/dist\/katex(?:\.min)?\.css(?:\?|$)/u.test(id.replaceAll('\\', '/'))) return
      const result = transform({
        filename: id, code: Buffer.from(code), sourceMap: true,
        visitor: { Rule: { 'font-face'(rule) {
          const descriptors = rule.value.properties.filter(property => property.type === 'source')
          if (descriptors.length === 0) throw new Error('KaTeX font face requires a WOFF2 source')
          for (const property of descriptors) {
            const sources = property.value.filter(source => source.type === 'url' && source.value.format?.type === 'woff2')
            if (sources.length === 0) throw new Error('KaTeX font face requires a WOFF2 source')
            property.value = sources
          }
          return rule
        } } },
      })
      return { code: result.code.toString(), map: result.map?.toString() }
    },
  }
}
