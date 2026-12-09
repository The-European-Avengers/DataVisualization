import type { ReactNode } from 'react'
import { REGIONS } from '../design/palette'

/**
 * The province legend, grouped under the five regions.
 *
 * Eleven swatches in one flat row is a wall of colour: a reader has to match
 * each chip against each mark, one at a time, with nothing to narrow the
 * search. Grouped, the legend says what the palette is built on — one hue per
 * region, one step of that hue per province — so a blue mark is placed in the
 * Capital Region before its exact shade is resolved, and only then against
 * the four blues. That is two cheap comparisons instead of one expensive one,
 * and it is the reason the colours are assigned by region in the first place.
 *
 * Each chart renders its own item: the bubble chart's are buttons that pin a
 * province, the landscape's are plain text. Only the grouping is shared.
 */
export function ProvinceLegend({
  item,
  includes,
}: {
  /** Renders one province. */
  item: (code: string) => ReactNode
  /** Optional filter, for a chart that is not drawing all eleven. */
  includes?: (code: string) => boolean
}) {
  return (
    <ul className="legend legend-regions">
      {REGIONS.map((region) => {
        const codes = includes ? region.codes.filter(includes) : region.codes
        if (codes.length === 0) return null
        return (
          <li key={region.key} className="legend-region">
            <span
              className="legend-region-name"
              title={`${region.name} — drawn in ${region.hue}`}
            >
              {region.name}
            </span>
            <ul className="legend-region-items">
              {codes.map((code) => (
                <li key={code}>{item(code)}</li>
              ))}
            </ul>
          </li>
        )
      })}
    </ul>
  )
}
