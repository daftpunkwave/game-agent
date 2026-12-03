/**
 * The game-agent mark: the stroked G of the Web front end's favicon (`apps/web/public/favicon.svg`), drawn in
 * currentColor for in-app compositions. Its path data and viewBox are exported for consumers that compose their own
 * svg around the same geometry.
 */
import type { IconProps } from './icons/props.ts'

/** The G stroke, in the favicon's 64-unit canvas; the favicon draws the same path on its tile. */
export const BRAND_MARK_PATH = 'M44 22a14 14 0 1 0 2 14H33'

/** Stroke width of {@link BRAND_MARK_PATH}, in the same units. */
export const BRAND_MARK_STROKE_WIDTH = 7

/** A square viewBox cropped around the stroked G, so the mark fills its box like the other icons. */
export const BRAND_MARK_VIEWBOX = '14.5 12.7 36 36'

/**
 * Render the mark.
 * @param props.size - width and height in px (default 24).
 * @param props.className - extra class for layout placement.
 * @returns the mark svg (aria-hidden; pair it with visible text or a label).
 */
export function BrandMark({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} className={className} viewBox={BRAND_MARK_VIEWBOX} fill="none" aria-hidden="true">
      <path
        d={BRAND_MARK_PATH}
        stroke="currentColor"
        strokeWidth={BRAND_MARK_STROKE_WIDTH}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
