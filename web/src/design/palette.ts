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
 * The four areas of Denmark, and the provinces each one holds.
 *
 * Not the five statistical *regioner* (NUTS2) but the four parts of the
 * country a reader actually meets: the capital, the rest of Zealand, the
 * island of Funen, and the Jutland peninsula. Two of them happen to coincide
 * with NUTS2 regions and two do not — Jutland runs across three of them, and
 * Funen is the other half of the one South Jutland belongs to — so the
 * grouping is written out here rather than read off the province codes.
 *
 * "Area" rather than "region" throughout, because `controls.regions` already
 * means the provinces a reader has picked.
 *
 * Provinces are listed within an area in code order, which is the order
 * Danmarks Statistik uses and which happens to be meaningful both times it
 * has to carry four: centre outwards in the capital — the city, its suburbs,
 * the commuter belt, then Bornholm — and south to north up Jutland. The
 * palette below follows that order into lightness, so the darkest shade of an
 * area is its innermost or its southernmost province.
 */
export const AREAS = [
  {
    key: 'capital',
    name: 'Capital Region',
    da: 'Hovedstaden',
    /** The hue family this area's provinces are drawn in. */
    hue: 'slate',
    codes: ['DK011', 'DK012', 'DK013', 'DK014'],
  },
  {
    key: 'zealand',
    name: 'Zealand',
    da: 'Sjælland',
    hue: 'magenta',
    codes: ['DK021', 'DK022'],
  },
  {
    key: 'funen',
    name: 'Funen',
    da: 'Fyn',
    hue: 'green',
    codes: ['DK031'],
  },
  {
    key: 'jutland',
    name: 'Jutland',
    da: 'Jylland',
    hue: 'red to yellow',
    codes: ['DK032', 'DK041', 'DK042', 'DK050'],
  },
] as const

export type Area = (typeof AREAS)[number]

/** The area a province belongs to. */
export const AREA_OF: ReadonlyMap<string, Area> = new Map(
  AREAS.flatMap((area) => area.codes.map((code) => [code, area] as const)),
)

/**
 * Province identity colours — the eleven landsdele, grouped by area.
 *
 * **These eleven were chosen by hand and supplied directly.** Earlier versions
 * of this palette were solved numerically against the criteria in
 * `scripts/validate_palette.js`; this one was not, and it does not meet them.
 * The constants below are the brief now. What follows is what they measure, so
 * that whoever reads this knows what the charts are and are not doing.
 *
 * **Grouping.** The Capital Region is four muted slates (hue 227-244, chroma
 * only 9-18 — far greyer than the other areas), Zealand two magentas (343,
 * 349), Funen a single green (155). Jutland is *not* one hue family: it runs
 * red at the south (scab, hue 30) through rust (46) to yellow-green at the
 * north (bile 110, pus 96). The four-families-four-areas rule described below
 * therefore holds for three areas out of four, and a reader who learns "one
 * area, one colour" will be wrong about Jutland.
 *
 * **Lightness runs L* 10 to L* 84**, much wider than the L* 40-71 band used
 * before. Three colours fail the 2.2:1 contrast floor against the light paper:
 * sterile `#a3cedc` at 1.65:1, bile `#a6b828` at 2.15:1 and pus `#e8d36b` at
 * 1.47:1. As thin line strokes those three are faint on white.
 *
 * **Colour-blind separation is the real cost.** Measured worst pairs:
 *
 * | view         | worst dE | pair            |
 * | ------------ | -------- | --------------- |
 * | normal       | 19.2     | pond / bruise   |
 * | protanopia   | **6.2**  | bruise / pepto  |
 * | deuteranopia | 10.5     | pond / clot     |
 * | tritanopia   | 8.7      | pond / gangrene |
 *
 * The brief asks for 15. At dE 6.2 a red-blind reader cannot tell North
 * Zealand from West and South Zealand — one a Capital Region province and one
 * a Zealand province, so the area grouping does not rescue it either. The
 * previous palette held 16.7 in every view. `validate_palette.js` reports
 * these as failures; they are real, not a stale threshold.
 *
 * Because of that, the direct labelling matters more here than it did before,
 * not less: every mark is labelled in place, the legend names each province
 * under its area, and every chart has a table view. Colour is decoration on
 * top of those; it is not reliably carrying identity for every reader.
 */
export const PROVINCE_COLOR: Record<string, string> = {
  // Capital Region — muted slates, lightening outwards from the centre
  DK011: '#0b1d26', // City of Copenhagen — sludge
  DK012: '#2a5c6a', // Copenhagen Suburbs — pond
  DK013: '#5e8b9e', // North Zealand — bruise
  DK014: '#a3cedc', // Bornholm — sterile
  // Zealand — magentas
  DK021: '#6e1e52', // East Zealand — clot
  DK022: '#d978a8', // West and South Zealand — pepto
  // Funen — green, on its own
  DK031: '#1e6b43', // Funen — gangrene
  // Jutland — red at the south running to yellow-green at the north
  DK032: '#4a0e0e', // South Jutland — scab
  DK041: '#9e3b18', // West Jutland — rust
  DK042: '#a6b828', // East Jutland — bile
  DK050: '#e8d36b', // North Jutland — pus
}

/**
 * Fixed drawing and legend order: area by area, east to west, and within an
 * area in code order — which is the order `AREAS` already lists, so the two
 * can never drift apart.
 */
export const PROVINCE_ORDER = AREAS.flatMap((a) => a.codes as readonly string[])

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
