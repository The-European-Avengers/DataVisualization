import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { max } from 'd3-array'
import { scaleLinear } from 'd3-scale'
import { ControlBar } from '../components/ControlBar'
import { ProvinceLegend } from '../components/ProvinceLegend'
import { Tooltip } from '../components/Tooltip'
import { useMeasure } from '../components/useMeasure'
import { useDataset } from '../data/DataContext'
import { fmtRatio } from '../data/format'
import { isLowSample, ratioOf, slice } from '../data/selectors'
import { AREA_OF, PROVINCE_ORDER, provinceColor } from '../design/palette'
import { useAnimatedYear, usePlayback } from '../state/playback'
import { oneBasis, oneProperty, useControls } from '../state/useControls'
import {
  DEPTH_YEARS,
  LandscapeScene,
  hasWebgl,
  type Column,
  type HoverInfo,
} from '../landscape/scene'

/** One rotation press, in radians: an eighth of a turn. */
const TURN = Math.PI / 4
const ZOOM_STEP = 0.78

/** Axis ticks read as 2, 4, 6 — not as 2.00, which is a tooltip's job. */
const fmtTick = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

const INFO = `Bar height is the average sale price in that province and year divided by the average annual family income in the same province and year — the number of whole years of income a home costs, with nothing saved and nothing spent. Depth is time: 1995 stands nearest the reader and 2024 at the far end, in five-year steps plus the final year. The eleven figures are the eleven provinces, one at the head of each lane, and they do not move: what grows is the landscape in front of them. The height scale is the same for every province and every year, and it is re-solved whenever the property type, household or income basis changes, so bars are comparable across the whole view but not across two different settings of the filters. Province colours are the same eleven used by every other view here, and they are grouped by area: one hue family per part of the country, one shade of it per province — muted slates for the Capital Region, magentas for the rest of Zealand, a green-to-yellow run across Jutland, and a rust red for Funen. Neighbouring lanes in the same area are therefore shades of one colour, so the scene reads left to right as a slate block, then magenta, then Jutland shifting from deep green in the south to yellow in the north, and a single rust lane for Funen at the far end. These shades were chosen by hand rather than solved for perceptual distance, and several pairs are close under colour blindness, so the lane labels rather than the colours are what identify a province. Colour never carries identity alone: each lane is named in front of its figure, the legend names every province under its area, and the table view carries the numbers.`

const HINT =
  'Press play, or drag the year slider, to grow the landscape from 1995 to 2024. A row finishes rising exactly as the playhead reaches its year. Drag to orbit, scroll to zoom, hover a bar or a figure to read a province, and press ⌂ to come back to the opening view.'

/**
 * The landscape: eleven provinces across, seven snapshots of thirty years
 * deep.
 *
 * The same measure as the choropleth and the ranking, in the one arrangement
 * neither of them can make — province against year against value, all three
 * at once. The flat charts each give up a dimension: the map shows one year,
 * the line chart shows every year but makes eleven lines cross, and the
 * heatmap keeps both but spends colour on the value, which is the hardest
 * channel to read a magnitude from. Here the value is height, which is the
 * easiest, and the cost is occlusion — which is why the camera can be moved.
 */
export function Landscape() {
  const { rows, meta, provinceByCode } = useDataset()
  const [controls] = useControls()
  const clock = usePlayback()
  const [boxRef, size] = useMeasure<HTMLDivElement>()
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const sceneRef = useRef<LandscapeScene | null>(null)
  const [hover, setHover] = useState<HoverInfo | null>(null)
  const [showInfo, setShowInfo] = useState(false)
  const [showTable, setShowTable] = useState(false)
  const [webgl] = useState(hasWebgl)

  const basis = oneBasis(controls)

  /*
    The scene's own frame loop reads the playhead through this rather than
    through the `clock` object: the provider hands out a fresh clock whenever
    play, pause or speed changes, and taking it as an effect dependency would
    tear the loop down and rebuild it on every one of those — which is exactly
    the moment a stutter is most visible.
  */
  const clockRef = useRef(clock)
  useEffect(() => {
    clockRef.current = clock
  }, [clock])

  /** The eleven lanes, east of the Great Belt first, as everywhere else. */
  const columns = useMemo<Column[]>(
    () =>
      PROVINCE_ORDER.filter((code) => provinceByCode.has(code)).map((code) => {
        const province = provinceByCode.get(code)!
        return {
          code,
          name: province.name,
          da: province.da,
          color: provinceColor(code),
        }
      }),
    [provinceByCode],
  )

  const byCode = useMemo(
    () => new Map(columns.map((column) => [column.code, column])),
    [columns],
  )

  /*
    Keyed on the two fields it actually reads, not on the whole control
    object. `controls` is a fresh object on every query-string change, year
    included — and a new slice means a new `data`, which means `setData`,
    which rebuilds the axis and its canvas textures. None of that depends on
    the year: the year moves the bars, and the bars are moved by the frame
    loop.
  */
  const property = oneProperty(controls)
  const sliced = useMemo(
    () => slice(rows, { property_type: property, family_type: controls.family }),
    [rows, property, controls.family],
  )

  /** Province × displayed year, plus the scale the heights are solved against. */
  const data = useMemo(() => {
    const byKey = new Map<string, number>()
    const sales = new Map<string, boolean>()
    for (const row of sliced) {
      byKey.set(`${row.nuts3}:${row.year}`, ratioOf(row, basis))
      sales.set(`${row.nuts3}:${row.year}`, isLowSample(row))
    }

    const values = new Map<string, number[]>()
    for (const column of columns) {
      values.set(
        column.code,
        DEPTH_YEARS.map((year) => byKey.get(`${column.code}:${year}`) ?? Number.NaN),
      )
    }

    /*
      The ceiling is the largest value anywhere in the view, rounded out to a
      tick — not a percentile. Eleven bars by seven years is 77 values, and a
      percentile would put City of Copenhagen through the top of the frame in
      every year after 2000, which in a 3D scene means its roof leaves the
      screen and takes the reading with it. A true maximum costs the shorter
      provinces some of the scale and keeps every roof visible and in
      proportion, which is the trade worth making here.
    */
    const top =
      max(
        [...values.values()].flat().filter((v) => Number.isFinite(v)),
      ) ?? 1
    // `nice()` at its default count, not nice(5): asking for five ticks over
    // a maximum of 15.6 rounds the ceiling all the way out to 20 and spends a
    // fifth of every bar's height on empty air.
    const scale = scaleLinear().domain([0, top]).nice()
    const ceiling = scale.domain()[1]

    return {
      values,
      ceiling,
      ticks: scale.ticks(5).filter((t) => t > 0 && t <= ceiling),
      format: fmtTick,
      unit: 'years of income',
      lowSample: sales,
    }
  }, [sliced, columns, basis])

  const onHover = useCallback((info: HoverInfo | null) => setHover(info), [])

  /*
    The host is held in state, not a ref: it is unmounted and remounted every
    time the reader switches to the table and back, and an effect keyed on a
    ref would keep a scene whose canvas is no longer in the document.
  */
  const stageRef = useCallback((el: HTMLDivElement | null) => setHost(el), [])

  /*
    The scene is held in a ref, not in state: it is an external system, and
    putting it in state means a second render pass before anything can be
    drawn into it. The three effects below are declared *after* this one, so on
    the commit where the stage appears they run in that order and the ref is
    already set by the time they read it. They take `host` as a dependency for
    the same reason — it is what the scene's own lifetime is keyed to.
  */
  useEffect(() => {
    if (!host || !webgl) return
    const scene = new LandscapeScene(host, columns, onHover)
    sceneRef.current = scene
    return () => {
      scene.dispose()
      sceneRef.current = null
    }
  }, [host, columns, onHover, webgl])

  useEffect(() => {
    sceneRef.current?.setData(data)
  }, [host, data])

  useEffect(() => {
    sceneRef.current?.resize(size.width, size.height)
  }, [host, size.width, size.height])

  useEffect(() => {
    if (!host) return
    let frame = 0
    const tick = () => {
      sceneRef.current?.update(clockRef.current.getFrac())
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [host])

  const table = (
    <table className="data-table">
      <thead>
        <tr>
          <th scope="col">Province</th>
          {DEPTH_YEARS.map((year) => (
            <th scope="col" className="num" key={year}>
              {year}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {columns.map((column) => (
          <tr key={column.code}>
            <th scope="row">{column.name}</th>
            {data.values.get(column.code)!.map((value, i) => (
              <td className="num" key={DEPTH_YEARS[i]}>
                {Number.isFinite(value) ? fmtRatio(value) : '—'}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )

  return (
    <div className="page page-fit landscape-page">
      <div className="page-head">
        <p className="eyebrow">
          <span>In three dimensions</span>
          <span className="eyebrow-sep">·</span>
          11 provinces × {DEPTH_YEARS.length} years
        </p>
        <p className="page-question">
          1 &amp; 1a. How many years of a family&rsquo;s income does an average
          home cost, and where has that grown fastest since{' '}
          <span className="num">{meta.years[0]}</span>?
        </p>
      </div>

      <div className="control-bar-wrap">
        <ControlBar uses={['property', 'family', 'basis', 'year']} />
      </div>

      <section className="chart landscape-chart">
        <header className="chart-head">
          <div className="chart-titles">
            <h2>Thirty years of affordability, as a landscape</h2>
            <p className="chart-sub">
              Years of family income per average home · 1995 nearest, 2024
              furthest
            </p>
          </div>
          <div className="chart-actions">
            <button
              type="button"
              aria-pressed={showTable}
              onClick={() => setShowTable((v) => !v)}
            >
              {showTable ? 'Scene' : 'Table'}
            </button>
            <button
              type="button"
              aria-expanded={showInfo}
              aria-controls="landscape-info"
              onClick={() => setShowInfo((v) => !v)}
            >
              <span aria-hidden="true">i</span>
              <span className="visually-hidden">About this view</span>
            </button>
          </div>
        </header>

        {showInfo && (
          <div className="chart-info" id="landscape-info">
            <p className="chart-question">
              1 &amp; 1a. How have prices evolved against income, and where?
            </p>
            <p>{INFO}</p>
            <p className="chart-info-hint">{HINT}</p>
          </div>
        )}

        <div className="chart-body">
          {showTable ? (
            <div className="table-scroll">{table}</div>
          ) : (
            <>
              <div className="chart-legend-row">
                <ProvinceLegend
                  includes={(code) => byCode.has(code)}
                  item={(code) => (
                    <>
                      <span
                        className="swatch"
                        style={{ background: byCode.get(code)!.color }}
                        aria-hidden="true"
                      />
                      {byCode.get(code)!.name}
                    </>
                  )}
                />
              </div>

              <div className="plot-area landscape-plot" ref={boxRef}>
                {webgl ? (
                  <>
                    <div
                      className="landscape-stage"
                      ref={stageRef}
                      role="img"
                      aria-label={`Three-dimensional landscape: years of family income per average home, eleven Danish provinces, ${DEPTH_YEARS[0]} to ${DEPTH_YEARS[DEPTH_YEARS.length - 1]}. The table view carries the same numbers.`}
                    />
                    <YearReadout />
                    {hover && (
                      <Tooltip
                        state={{
                          x: hover.x,
                          y: hover.y,
                          content: (
                            <>
                              <strong>{hover.name}</strong>
                              <div className="tip-da">{hover.da}</div>
                              <dl>
                                {/*
                                  The area first: it is what the colour of the
                                  lane says, so the tooltip confirms the
                                  reading rather than starting a new one.
                                */}
                                <div className="tip-pair">
                                  <dt>Area</dt>
                                  <dd>{AREA_OF.get(hover.code)?.name ?? '—'}</dd>
                                </div>
                                <div className="tip-pair">
                                  <dt>Year</dt>
                                  <dd className="num">{hover.year}</dd>
                                </div>
                                <div className="tip-pair">
                                  <dt>Years of income</dt>
                                  <dd className="num">
                                    {Number.isFinite(hover.value)
                                      ? fmtRatio(hover.value)
                                      : '—'}
                                  </dd>
                                </div>
                              </dl>
                              {data.lowSample.get(`${hover.code}:${hover.year}`) && (
                                <p className="tip-warn">⚠ low sample</p>
                              )}
                            </>
                          ),
                        }}
                        width={size.width}
                        height={size.height}
                      />
                    )}

                    <div className="scene-controls">
                      <button
                        type="button"
                        onClick={() => sceneRef.current?.rotate(-TURN)}
                        title="Turn the view left"
                      >
                        <span aria-hidden="true">↶</span>
                        <span className="visually-hidden">Turn the view left</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => sceneRef.current?.rotate(TURN)}
                        title="Turn the view right"
                      >
                        <span aria-hidden="true">↷</span>
                        <span className="visually-hidden">Turn the view right</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => sceneRef.current?.zoomBy(ZOOM_STEP)}
                        title="Zoom in"
                      >
                        <span aria-hidden="true">+</span>
                        <span className="visually-hidden">Zoom in</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => sceneRef.current?.zoomBy(1 / ZOOM_STEP)}
                        title="Zoom out"
                      >
                        <span aria-hidden="true">−</span>
                        <span className="visually-hidden">Zoom out</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => sceneRef.current?.resetView()}
                        title="Back to the opening view"
                      >
                        <span aria-hidden="true">⌂</span>
                        <span className="visually-hidden">
                          Back to the opening view
                        </span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="pending">
                    <p className="pending-note">
                      This browser has no WebGL, so the landscape cannot be
                      drawn. The same figures are in the table view above, and
                      on the <a href="#/chart/heatmap">heatmap</a>.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {!showInfo && <p className="chart-hint">{HINT}</p>}
      </section>
    </div>
  )
}

/**
 * The year the landscape currently stands at, large, over the scene.
 *
 * Its own component for one reason: it reads the playhead, which changes
 * sixty times a second while the animation runs. Rendering it here keeps that
 * re-render to one number, instead of re-rendering the legend, the controls
 * and the whole table on every frame of playback.
 */
function YearReadout() {
  const frac = useAnimatedYear()
  return (
    <p className="landscape-year num" aria-hidden="true">
      {Math.round(frac)}
    </p>
  )
}
