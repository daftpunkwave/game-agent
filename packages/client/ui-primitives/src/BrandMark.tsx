/**
 * Game Agent's paired-gateway mark: two filled channels around shared open space.
 * The same contours serve the sidebar and Web favicon without a painted knockout.
 */
import type { IconProps } from './icons/props.ts'

/** Upper-left gateway contour on the shared 256-unit square canvas. */
export const BRAND_MARK_PATH = 'M60 28H172L132 68H76C70.8 68 68 70.8 68 76V172L28 132V60C28 40 40 28 60 28Z'

/** Lower-right gateway contour, paired with the upper-left contour by a half turn. */
export const BRAND_MARK_GLYPH = 'M196 228H84L124 188H180C185.2 188 188 185.2 188 180V84L228 124V196C228 216 216 228 196 228Z'

/** Square canvas shared with the favicon before its tile placement transform. */
export const BRAND_MARK_VIEWBOX = '0 0 256 256'

/**
 * Render the mark.
 * @param props.size - width and height in px (default 24).
 * @param props.className - extra class for layout placement.
 * @returns the mark svg (aria-hidden; pair it with visible text or a label).
 */
export function BrandMark({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} className={className} viewBox={BRAND_MARK_VIEWBOX} aria-hidden="true">
      <path d={`${BRAND_MARK_PATH} ${BRAND_MARK_GLYPH}`} fill="currentColor" fillRule="evenodd" />
    </svg>
  )
}
