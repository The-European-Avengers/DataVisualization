import { interpolateRgb } from 'd3-interpolate'

/**
 * The validated colourblind-safe categorical palette, in fixed slot order.
 * Hues are assigned by slot and never cycled — a 9th series folds into
 * "Other", small multiples, or emphasis. See PLAN.md §2.3.
 *
 * Slots 4, 7 and 8 were re-solved after `scripts/validate_palette.js` showed
 * the original set failing its own brief: the old violet sat ΔE 7.4 from the
 * blue under deuteranopia, the old red ΔE 9.7 from the orange under
 * tritanopia, and the old yellow cleared only 2.1:1 against the light paper.
 * The replacements keep each slot's hue family while holding ΔE >= 11.5 in
 * all four views. The one pair still under 15 is aqua against magenta under
 * deuteranopia, and no chart draws those two together: aqua is a third-series
 * colour, magenta is reserved for singles against the blue of couples.
 */
export const SERIES = [
  '#2a78d6', // 1 blue
  '#eb6834', // 2 orange
  '#1baf7a', // 3 aqua
  '#989d08', // 4 olive
  '#e87ba4', // 5 magenta
  '#008300', // 6 green
  '#9062aa', // 7 violet
  '#ad302b', // 8 red
] as const

/**
 * The five Danish regions, and the provinces each one holds.
 *
 * Not an invention of this dashboard: Denmark's statistical geography is a
 * two-level hierarchy — five *regioner* (NUTS2) divided into eleven
 * *landsdele* (NUTS3) — and a province carries its region in the first four
 * characters of its code, so `DK011` belongs to `DK01`. The dataset ships
 * only the eleven, so the five are reconstructed here from the codes.
 *
 * The provinces are listed within each region in code order, which for the
 * Capital Region runs centre outwards: the city, its suburbs, the commuter
 * belt beyond, then Bornholm. The palette below follows that order into
 * lightness, so the darkest shade of a family is its innermost province.
 */
export const REGIONS = [
  {
    key: 'DK01',
    name: 'Capital Region',
    da: 'Hovedstaden',
    /** The hue family this region's provinces are drawn in. */
    hue: 'blue',
    codes: ['DK011', 'DK012', 'DK013', 'DK014'],
  },
  {
    key: 'DK02',
    name: 'Zealand',
    da: 'Sjælland',
    hue: 'magenta',
    codes: ['DK021', 'DK022'],
  },
  {
    key: 'DK03',
    name: 'Southern Denmark',
    da: 'Syddanmark',
    hue: 'ochre',
    codes: ['DK031', 'DK032'],
  },
  {
    key: 'DK04',
    name: 'Central Jutland',
    da: 'Midtjylland',
    hue: 'red',
    codes: ['DK041', 'DK042'],
  },
  {
    key: 'DK05',
    name: 'North Jutland',
    da: 'Nordjylland',
    hue: 'lime',
    codes: ['DK050'],
  },
] as const

export type Region = (typeof REGIONS)[number]

/** A province's region key, read straight off its NUTS3 code. */
export const regionKeyOf = (nuts3: string) => nuts3.slice(0, 4)

const REGION_BY_KEY = new Map<string, Region>(REGIONS.map((r) => [r.key, r]))

/** The region a province belongs to, or undefined for an unknown code. */
export const regionOf = (nuts3: string): Region | undefined =>
  REGION_BY_KEY.get(regionKeyOf(nuts3))

/**
 * Province identity colours — the eleven landsdele, grouped by region.
 *
 * **One hue family per region, one shade of it per province.** The Capital
 * Region is four blues, Zealand two magentas, Southern Denmark two ochres,
 * Central Jutland two reds, North Jutland one lime. This is the whole idea:
 * eleven unrelated colours make a reader match each mark against each of
 * eleven legend chips, which is a search; eleven colours in five families
 * make them place the mark in a region first and only then pick among two to
 * four shades, which is two easy steps instead of one hard one. It also means
 * a chart shows regional structure without being asked to — the Capital
 * Region reads as a block of blue wherever its four provinces sit together.
 *
 * Within a family, darker is further in: City of Copenhagen is the deepest
 * blue, Bornholm the palest.
 *
 * **The shades are solved for, not picked.** Grouping by hue costs perceptual
 * distance — that is the trade it makes — so what is left is spent carefully:
 * maximise the smallest CIELAB ΔE between *any* two provinces under normal
 * vision and under simulated protanopia, deuteranopia and tritanopia at once,
 * subject to every colour clearing the contrast floor against the light paper,
 * every family reading as a lightness ramp of one hue, and no colour turning
 * neon. The result holds ΔE >= 20 in all four views, which is where the
 * ungrouped palette it replaces stood — the grouping is free. For comparison,
 * the notebook's hand-picked eleven collapse to ΔE 1.9 under protanopia, where
 * its brown and red become the same colour.
 *
 * Two further properties:
 *
 * - **East is cool, west is warm.** The two island regions take the blues and
 *   magentas, the three mainland ones the ochres, reds and lime, so the Great
 *   Belt split is still legible from temperature alone — a second, redundant
 *   encoding of research question 2, now nested inside the regional one.
 * - **The light surface only.** These are drawn on paper in every view that
 *   uses them; the globe is the one dark ground in the dashboard and it
 *   encodes magnitude with `SEQ_RED`, not identity. So the dark-surface
 *   contrast floor is not a constraint here, which is what makes a navy deep
 *   enough to anchor a four-step family possible at all.
 *
 * Colour still never carries identity on its own: every chart that uses this
 * map also labels its marks directly, lists the names in a legend grouped by
 * region, and offers the table view. Re-check any change with
 * `node scripts/validate_palette.js`.
 */
export const PROVINCE_COLOR: Record<string, string> = {
  // Capital Region — blues, deepest at the centre
  DK011: '#122b9e', // City of Copenhagen — deep blue
  DK012: '#165d9e', // Copenhagen Suburbs — steel blue
  DK013: '#1d89e6', // North Zealand — bright blue
  DK014: '#94a7e3', // Bornholm — pale periwinkle
  // Zealand — magentas
  DK021: '#991472', // East Zealand — deep magenta
  DK022: '#ec5e9d', // West and South Zealand — rose
  // Southern Denmark — ochres
  DK031: '#82670e', // Funen — dark ochre
  DK032: '#b59c4b', // South Jutland — sand
  // Central Jutland — reds
  DK041: '#621d17', // West Jutland — maroon
  DK042: '#d0403a', // East Jutland — red
  // North Jutland — lime
  DK050: '#8ab61c', // North Jutland — lime
}

/**
 * Fixed drawing and legend order: region by region, east to west, and within
 * a region in code order — which is the order `REGIONS` already lists, so the
 * two can never drift apart.
 */
export const PROVINCE_ORDER = REGIONS.flatMap((r) => r.codes as readonly string[])

export const provinceColor = (nuts3: string) => PROVINCE_COLOR[nuts3] ?? MUTED

/** Sequential ramp for magnitude: one hue, light to dark. */
export const SEQ_BLUE = [
  '#cde2fb',
  '#9ec5f4',
  '#6da7ec',
  '#3987e5',
  '#256abf',
  '#184f95',
  '#0d366b',
] as const

/** Piecewise interpolation across the ramp. t is clamped to [0, 1]. */
export function seqColor(t: number): string {
  if (!Number.isFinite(t)) return SEQ_BLUE[0]
  const x = Math.min(Math.max(t, 0), 1) * (SEQ_BLUE.length - 1)
  const i = Math.min(Math.floor(x), SEQ_BLUE.length - 2)
  return interpolateRgb(SEQ_BLUE[i], SEQ_BLUE[i + 1])(x - i)
}

/**
 * The same ramp in red, for magnitude on a dark ground.
 *
 * The globe is the one dark surface in the dashboard, and a ramp built to
 * read as light-to-dark on white paper reads as invisible-to-visible on it.
 * This is the blue ramp's twin — one hue, seven steps of the same lightness
 * spacing — in the red the globe uses as its accent. Read it backwards, from
 * the dark end, and it works on the dark ground the way the blue one works on
 * paper.
 */
export const SEQ_RED = [
  '#fcdbd4',
  '#f7b3a6',
  '#ef8878',
  '#e2583f',
  '#bd3e28',
  '#8f2c1c',
  '#5c1a10',
] as const

/** Piecewise interpolation across the red ramp. t is clamped to [0, 1]. */
export function seqRedColor(t: number): string {
  if (!Number.isFinite(t)) return SEQ_RED[0]
  const x = Math.min(Math.max(t, 0), 1) * (SEQ_RED.length - 1)
  const i = Math.min(Math.floor(x), SEQ_RED.length - 2)
  return interpolateRgb(SEQ_RED[i], SEQ_RED[i + 1])(x - i)
}

/** Binary comparisons take slots 1 and 2. */
export const SIDE_COLOR = { east: SERIES[0], west: SERIES[1] } as const
export const FAMILY_COLOR = { couples: SERIES[0], singles: SERIES[4] } as const
export const PROPERTY_COLOR = {
  one_family_house: SERIES[0],
  owner_occupied_flat: SERIES[1],
} as const
/** Income basis, when a chart draws both: slots 1 and 2 again. */
export const BASIS_COLOR = { disposable: SERIES[0], pretax: SERIES[1] } as const

/** Price against income, wherever the two are drawn together. */
export const PRICE_COLOR = SERIES[0]
export const INCOME_COLOR = SERIES[1]

/** Neutral grey for de-emphasised series in an 11-line chart. */
export const MUTED = '#c9c8c2'
