import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Fog,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Label, type LabelStyle } from './labels'
import { disposeFigureGeometry, makeFigure } from './figure'

/**
 * The seven snapshots laid out in depth, nearest to furthest.
 *
 * Seven, not thirty. Thirty rows of eleven bars is 330 boxes, which from a
 * three-quarter camera is a solid hedge: the front row hides everything
 * behind it and nothing can be read. Five-year steps keep the shape of the
 * three decades — the boom, the crash, the long climb — while leaving air
 * between the rows to see down the columns. 2024 is kept even though it
 * breaks the step, because the last year in the data is the one a reader
 * wants to compare 1995 against.
 */
export const DEPTH_YEARS = [1995, 2000, 2005, 2010, 2015, 2020, 2024] as const

/* ------------------------------------------------------------ the layout */

/** Province pitch across X, and the width a bar takes of it. */
const COL_GAP = 2.5
const BAR_W = 1.55

/** Year pitch into Z, and the depth a bar takes of it. */
const ROW_GAP = 2.3
const BAR_D = 1.45

/** World height of a bar standing at the full scale. */
const MAX_BAR_H = 8.2

/**
 * How long a row takes to grow, in years of the playhead.
 *
 * A row is *finished* exactly when the playhead reaches its own year, so it
 * starts this far before it: at 1995 the nearest row is already standing,
 * which is where the animation is meant to begin, and at 2024 the furthest
 * one has just arrived, which is where it is meant to end. In between, the
 * row currently growing is the one the year readout is counting towards.
 */
const GROW_SPAN = 2.5

/**
 * Eleven lanes and seven rows, both fixed. The provinces are the eleven
 * landsdele the whole dashboard is built on, and the years are the list
 * above; the caller passes the eleven in drawing order, and the layout below
 * is solved for that count rather than for whatever happens to arrive.
 */
const COLS = 11
const ROWS = DEPTH_YEARS.length

const xOf = (i: number) => (i - (COLS - 1) / 2) * COL_GAP
const zOf = (i: number) => ((ROWS - 1) / 2 - i) * ROW_GAP

const HALF_W = ((COLS - 1) / 2) * COL_GAP + BAR_W / 2
const Z_FRONT = zOf(0)
const Z_BACK = zOf(ROWS - 1)

/** Where the figures stand: one row-pitch clear of 1995, facing into it. */
const FIG_Z = Z_FRONT + ROW_GAP * 1.2

/**
 * Where the province names are written: on the slab in front of the figures,
 * in two ranks.
 *
 * In front, because a name floating at head height sits against whichever
 * province's bars happen to be behind it, and eleven of those are unreadable
 * at any camera angle. On the empty front of the slab each name has clear
 * paper under it — and this far in front, because the camera looks down at
 * about thirty-four degrees, where a unit of height costs roughly twice the
 * screen that a unit of depth buys back: a name standing a unit or so forward
 * still ran up the legs of the figure it belonged to.
 */
const NAME_Z = FIG_Z + 2.8
/*
  The stagger is deep rather than shallow for a reason that only shows up once
  it is drawn: a step of one lane to the right moves a label down the screen,
  and a step forward moves it down too, so a small stagger leaves every other
  pair of names side by side at the same height with nothing between them. At
  this depth the two ranks separate vertically by more than a label is tall,
  and the pairs that stay level are two lanes apart instead of one.
*/
const NAME_STAGGER = 2.6

/** The slab the whole composition stands on. */
const SLAB_FRONT = NAME_Z + NAME_STAGGER + 1.2
const SLAB_BACK = Z_BACK - 1.6

/*
  Where the year markers and the value axis are written.

  Both are on the right, which is the side the camera opens on.

  The years ran down the left edge at first, which is where a chart usually
  puts them — and it does not work here. The year column runs parallel to the
  lanes, so each year further back sits a little further behind City of
  Copenhagen, and City of Copenhagen is a wall: its 2024 bar is three times
  the height of anything in Jutland. From a camera off to the right, that wall
  leans out over everything to its left, and four of the seven years were
  hidden behind it however far out the column was pushed.

  On the right the nearest lane is North Jutland, whose bars are the shortest
  in the country, and nothing stands between the reader and either axis.
*/
const YEAR_X = HALF_W + 2.6
const AXIS_X = HALF_W + 5.4
const TICK_X = HALF_W + 6.6

/* ------------------------------------------------------------- the paper */

/*
  Taken from the design tokens rather than invented here: the scene is one
  more figure on the same paper as the charts, so its ground is `--surface-2`
  and its ink is `--text-secondary` and `--border`.
*/
const BG = '#f4f3ef'
const GROUND = '#efeee8'
const SLAB = '#f7f6f2'
const GRID = '#dcdbd6'
const GUIDE = '#e4e3dd'
const INK = '#52514e'
const INK_STRONG = '#0b0b0b'
const HALO = 'rgba(252, 252, 251, 0.92)'

/** What a de-emphasised province fades towards while another one is hovered. */
const DIM = new Color('#cfcec8')
const DIM_MIX = 0.82

/* ------------------------------------------------------------ the camera */

const FOV = 42

/** Elevated three-quarter: up and to the right of 1995, looking down the years. */
const DEFAULT_PHI = 0.98
const DEFAULT_THETA = 0.52

/**
 * The points the opening view has to contain.
 *
 * A list of real corners rather than one axis-aligned box around everything.
 * The composition is a wide, shallow wedge sitting diagonally in the world,
 * and a box around it is mostly empty: framing to the box's corners left a
 * quarter of the plot as margin, and shrinking the fit to take that back cut
 * the one corner that was *not* empty — the near, right-hand rank of province
 * names. These are the extremes that actually carry something.
 */
const CONTENT_POINTS: Vector3[] = (() => {
  const points: Vector3[] = []
  // The bar field, floor to ceiling.
  for (const x of [-HALF_W, HALF_W])
    for (const y of [0, MAX_BAR_H])
      for (const z of [Z_BACK - BAR_D / 2, Z_FRONT + BAR_D / 2])
        points.push(new Vector3(x, y, z))
  // The figures, and the names in front of them — out to the width a name
  // reaches past the lane it belongs to.
  for (const x of [-HALF_W - 1.7, HALF_W + 1.7])
    for (const z of [FIG_Z, NAME_Z, NAME_Z + NAME_STAGGER])
      for (const y of [0, 2.6]) points.push(new Vector3(x, y, z))
  // The year markers down the right edge.
  for (const z of [Z_BACK, Z_FRONT])
    points.push(new Vector3(YEAR_X + 1.2, 0.9, z))
  // The value axis, its figures and its caption, further right and at the back.
  for (const y of [0, MAX_BAR_H + 2.3])
    points.push(new Vector3(TICK_X + 1.1, y, SLAB_BACK + 0.3))
  return points
})()

/** A little air around that, so nothing sits against an edge. */
const FIT = 1.02

const WORLD_UP = new Vector3(0, 1, 0)

/** How long an eased camera move takes. */
const MS = 440

export interface Column {
  code: string
  name: string
  /** Danish name, for the tooltip, as everywhere else. */
  da: string
  color: string
}

export interface LandscapeData {
  /** One value per year in `DEPTH_YEARS`, per province, keyed by NUTS code. */
  values: Map<string, number[]>
  /** The value a full-height bar stands for. */
  ceiling: number
  /** Axis ticks, in data units, excluding zero. */
  ticks: number[]
  format: (value: number) => string
  /** Short unit caption above the axis, e.g. "years of income". */
  unit: string
}

export interface HoverInfo {
  code: string
  name: string
  da: string
  color: string
  year: number
  value: number
  /** Pointer position within the host element, for the tooltip. */
  x: number
  y: number
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))
const easeOut = (k: number) => 1 - (1 - k) ** 3
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

const prefersReducedMotion = () =>
  typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches

export const hasWebgl = () => {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}

interface Palette {
  bar: MeshStandardMaterial
  body: MeshStandardMaterial
  limb: MeshStandardMaterial
  barBase: Color
  bodyBase: Color
  limbBase: Color
  barDim: Color
  bodyDim: Color
  limbDim: Color
}

/** A camera move in flight: spherical offset from the target, eased. */
interface CameraTween {
  from: Spherical
  to: Spherical
  t0: number
  ms: number
}

/**
 * The 3D landscape: eleven province columns, seven years deep.
 *
 * Imperative on purpose. The project has no react-three-fiber, and a scene
 * whose only per-frame inputs are the playhead and the pointer does not need
 * one: React owns the chrome around the canvas, this owns everything inside
 * it, and the two meet at `setData`, `update` and the hover callback.
 */
export class LandscapeScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera: PerspectiveCamera
  private readonly orbit: OrbitControls
  private readonly raycaster = new Raycaster()

  private readonly columns: Column[]
  private readonly palettes = new Map<string, Palette>()
  /** Seven bars per province, nearest year first. */
  private readonly bars = new Map<string, Mesh[]>()
  /** World height each bar is growing towards, before the reveal is applied. */
  private readonly heights = new Map<string, number[]>()
  private readonly values = new Map<string, number[]>()
  private readonly nameLabels = new Map<string, Label>()
  private readonly labels: Label[] = []
  private readonly pickable: Object3D[] = []

  private readonly barGeometry = new BoxGeometry(BAR_W, 1, BAR_D)
  private readonly guideMaterial: LineBasicMaterial
  private guides: LineSegments | null = null
  private axisLabels: Label[] = []

  private readonly onHover: (info: HoverInfo | null) => void
  private hovered: string | null = null
  private pointer: { x: number; y: number } | null = null
  private frac: number = DEPTH_YEARS[0]

  private tween: CameraTween | null = null
  /** Set once the reader moves the camera: after that a resize leaves it alone. */
  private userMoved = false
  /**
   * Whether anything has changed since the last frame was drawn.
   *
   * The loop runs every frame, but most of those frames have nothing to say:
   * the playhead is paused, the camera is at rest, nothing is hovered. Drawing
   * them anyway costs a full pass over two hundred meshes and, worse, a
   * 2048-square shadow map, which on a laptop is most of a frame's budget
   * spent redrawing the identical picture. Everything that can change the
   * image raises this, and nothing else draws.
   */
  private dirty = true
  /** Whether a bar has moved since the shadow map was last rebuilt. */
  private shadowsStale = true

  constructor(
    host: HTMLElement,
    columns: Column[],
    onHover: (info: HoverInfo | null) => void,
  ) {
    this.columns = columns
    this.onHover = onHover

    this.renderer = new WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    /*
      The light never moves, so the shadows depend only on the bars — not on
      the camera. Taking the map off automatic means orbiting and zooming,
      which is most of what happens on this page, never pays for it; it is
      rebuilt on the frames where a bar actually grows.
    */
    this.renderer.shadowMap.autoUpdate = false
    // PCFSoftShadowMap was removed in three 0.187; plain PCF with a filter
    // radius is what it falls back to anyway, asked for directly.
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.touchAction = 'none'
    host.append(this.renderer.domElement)

    this.scene.background = new Color(BG)
    /*
      Thin fog, starting just short of the front row. It is the one thing that
      makes seven identical rows read as seven *distances* rather than as a
      flat pattern — 2024 sits about a seventh of the way into it, which is
      enough to place it behind 1995 and not enough to change the colour a
      reader is comparing.
    */
    this.scene.fog = new Fog(BG, 34, 130)

    this.camera = new PerspectiveCamera(FOV, 1, 0.5, 400)
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement)
    this.orbit.enablePan = false
    this.orbit.enableDamping = !prefersReducedMotion()
    this.orbit.dampingFactor = 0.08
    this.orbit.rotateSpeed = 0.55
    this.orbit.zoomSpeed = 0.7
    this.orbit.minDistance = 14
    this.orbit.maxDistance = 120
    /*
      The camera stays above the slab and out of the sky. Going under the
      ground shows the bars from below, where nothing is readable and the
      shadows invert; going straight overhead throws away the third dimension,
      which is the one thing this view has that the bar chart does not.
    */
    this.orbit.minPolarAngle = 0.22
    this.orbit.maxPolarAngle = 1.46
    this.orbit.addEventListener('start', this.handleOrbitStart)

    this.guideMaterial = new LineBasicMaterial({ color: new Color(GUIDE), fog: false })

    this.buildLights()
    this.buildGround()
    this.buildGrid()
    this.buildColumns()
    this.openingView(0)

    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove)
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave)

    /*
      IBM Plex arrives from a stylesheet, so the first pass of every label may
      well be drawn in the system fallback at a different width. Redrawing once
      the fonts resolve is cheaper than blocking the scene on them.
    */
    if (document.fonts) {
      void document.fonts.ready.then(() => {
        for (const label of this.labels) label.redraw()
        this.dirty = true
      })
    }
  }

  /* ------------------------------------------------------------ building */

  private buildLights() {
    /*
      One shadow-casting key light from the front right, a fill from the
      opposite side to keep the shaded faces off black, and a sky/ground
      hemisphere so the tops of the bars pick up the paper they stand on.
      Three lights is the whole budget: the composition is read from the
      silhouettes and the shadows, not from specular detail.
    */
    const key = new DirectionalLight(0xffffff, 1.5)
    key.position.set(21, 34, 25)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.camera.left = -30
    key.shadow.camera.right = 30
    key.shadow.camera.top = 30
    key.shadow.camera.bottom = -30
    key.shadow.camera.near = 8
    key.shadow.camera.far = 95
    /*
      Both biases, and both needed. `bias` lifts the depth comparison off the
      surface, which is what stops a flat slab self-shadowing into stripes;
      `normalBias` pushes the lookup along the normal, which is what stops a
      bar detaching from its own shadow at the base. `radius` is how far the
      PCF filter spreads the edge.
    */
    key.shadow.bias = -0.0006
    key.shadow.normalBias = 0.03
    key.shadow.radius = 3
    this.scene.add(key)

    const fill = new DirectionalLight(0xffffff, 0.34)
    fill.position.set(-24, 16, -14)
    this.scene.add(fill)

    this.scene.add(new HemisphereLight(0xffffff, 0xd8d6cd, 0.78))
    this.scene.add(new AmbientLight(0xffffff, 0.22))
  }

  private buildGround() {
    const ground = new Mesh(
      new PlaneGeometry(220, 220),
      new MeshStandardMaterial({ color: new Color(GROUND), roughness: 0.96 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    this.scene.add(ground)

    // The slab, a shade lighter: it gives the eleven columns a single edge to
    // stand on, so the composition reads as one figure rather than eleven.
    const slab = new Mesh(
      new PlaneGeometry(TICK_X * 2 + 2.4, SLAB_FRONT - SLAB_BACK),
      new MeshStandardMaterial({ color: new Color(SLAB), roughness: 0.94 }),
    )
    slab.rotation.x = -Math.PI / 2
    slab.position.set(0, 0.008, (SLAB_FRONT + SLAB_BACK) / 2)
    slab.receiveShadow = true
    this.scene.add(slab)
  }

  /** Year rows, province separators and the year markers down the left edge. */
  private buildGrid() {
    const points: number[] = []
    const y = 0.016

    for (let i = 0; i < ROWS; i++) {
      const z = zOf(i)
      /*
        One unbroken line per year, from the far side of the field out to the
        year's own label. Through the bars rather than around them: it shows
        in the gaps between them, which is what ties a row of eleven into one
        year, and it is the lead-in that connects a label standing clear of
        the field to the row it names.
      */
      points.push(-HALF_W - 0.6, y, z, YEAR_X - 1.3, y, z)
    }

    // Separators sit in the gaps, never under a bar, so the eleven columns
    // read as parallel lanes even where every bar in a row is short.
    for (let i = 0; i < COLS - 1; i++) {
      const x = xOf(i) + COL_GAP / 2
      points.push(x, y, SLAB_FRONT - 0.4, x, y, SLAB_BACK + 0.4)
    }

    /*
      A stem from each figure's feet to its own name. The name has to stand
      clear of the figure to be readable, and under perspective anything
      standing clear of a thing in a row of eleven looks like it belongs to
      the thing next door — the leader line is what settles it, the same
      device the line chart uses on its end labels.
    */
    for (let i = 0; i < COLS; i++) {
      const x = xOf(i)
      points.push(x, y, FIG_Z - 0.3, x, y, NAME_Z + (i % 2) * NAME_STAGGER)
    }

    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
    this.scene.add(
      new LineSegments(
        geometry,
        new LineBasicMaterial({ color: new Color(GRID), fog: false }),
      ),
    )

    for (let i = 0; i < ROWS; i++) {
      const label = this.addLabel(String(DEPTH_YEARS[i]), {
        size: 30,
        weight: 600,
        color: INK,
        mono: true,
        halo: HALO,
        foot: true,
      })
      label.sprite.position.set(YEAR_X, 0.12, zOf(i))
      this.scene.add(label.sprite)
    }
  }

  /** The eleven columns: seven bars, a figure and a name apiece. */
  private buildColumns() {
    this.columns.forEach((column, i) => {
      const base = new Color(column.color)
      const palette: Palette = {
        barBase: base.clone(),
        // The figure is a shade deeper than the bars behind it, so it keeps
        // its own silhouette against them without taking a colour of its own
        // — it is the same province, read twice.
        bodyBase: base.clone().multiplyScalar(0.82),
        limbBase: base.clone().multiplyScalar(0.68),
        barDim: base.clone().lerp(DIM, DIM_MIX),
        bodyDim: base.clone().multiplyScalar(0.82).lerp(DIM, DIM_MIX),
        limbDim: base.clone().multiplyScalar(0.68).lerp(DIM, DIM_MIX),
        bar: new MeshStandardMaterial({
          color: base.clone(),
          roughness: 0.52,
          metalness: 0,
        }),
        body: new MeshStandardMaterial({
          color: base.clone().multiplyScalar(0.82),
          roughness: 0.62,
          metalness: 0,
        }),
        limb: new MeshStandardMaterial({
          color: base.clone().multiplyScalar(0.68),
          roughness: 0.62,
          metalness: 0,
        }),
      }
      // Emissive at zero intensity: the hovered province turns it up rather
      // than changing colour, so the highlight can never be read as data.
      palette.bar.emissive = base.clone()
      palette.bar.emissiveIntensity = 0
      this.palettes.set(column.code, palette)

      const x = xOf(i)
      const meshes: Mesh[] = []
      for (let r = 0; r < ROWS; r++) {
        const bar = new Mesh(this.barGeometry, palette.bar)
        bar.position.set(x, 0, zOf(r))
        bar.scale.y = 0.0001
        bar.visible = false
        bar.castShadow = true
        bar.receiveShadow = true
        bar.userData = { code: column.code, row: r }
        this.scene.add(bar)
        this.pickable.push(bar)
        meshes.push(bar)
      }
      this.bars.set(column.code, meshes)
      this.heights.set(column.code, new Array<number>(ROWS).fill(0))
      this.values.set(column.code, new Array<number>(ROWS).fill(Number.NaN))

      // Already built facing −Z, which is down its own column: 1995 first,
      // 2024 last. No rotation, or the feet would point back at the reader.
      const figure = makeFigure(palette.body, palette.limb)
      figure.position.set(x, 0, FIG_Z)
      figure.traverse((part) => {
        part.userData = { code: column.code, row: -1 }
      })
      this.scene.add(figure)
      this.pickable.push(figure)

      const name = this.addLabel(column.name, {
        size: 23,
        weight: 600,
        color: INK_STRONG,
        wrap: 118,
        halo: HALO,
        foot: true,
      })
      name.sprite.position.set(x, 0.14, NAME_Z + (i % 2) * NAME_STAGGER)
      this.scene.add(name.sprite)
      this.nameLabels.set(column.code, name)
    })
  }

  private addLabel(text: string, style: LabelStyle) {
    const label = new Label(text, style)
    this.labels.push(label)
    return label
  }

  /* ---------------------------------------------------------------- data */

  /**
   * New values, a new scale and new axis ticks. Nothing is rebuilt but the
   * axis: the eleven provinces and the seven years are fixed, so a change of
   * property type, household or income basis only moves the heights the bars
   * are growing towards, and `update` carries them there.
   */
  setData(data: LandscapeData) {
    for (const column of this.columns) {
      const values =
        data.values.get(column.code) ?? new Array<number>(ROWS).fill(Number.NaN)
      this.values.set(column.code, values)
      this.heights.set(
        column.code,
        values.map((v) =>
          Number.isFinite(v) && data.ceiling > 0
            ? clamp(v / data.ceiling, 0, 1) * MAX_BAR_H
            : 0,
        ),
      )
    }
    this.buildAxis(data)
    this.dirty = true
    this.shadowsStale = true
  }

  /**
   * The value axis: guide lines across the back of the slab at each tick, the
   * figures written at the right-hand end of them, and the unit above.
   *
   * At the back rather than the front for one reason — no bar ever stands in
   * front of it, so the scale stays readable at every angle the orbit allows,
   * and no row has to be looked through to read it.
   */
  private buildAxis(data: LandscapeData) {
    this.clearAxis()

    const points: number[] = []
    const z = SLAB_BACK + 0.3
    points.push(AXIS_X, 0, z, AXIS_X, MAX_BAR_H, z)
    for (const tick of data.ticks) {
      const y = (tick / data.ceiling) * MAX_BAR_H
      if (y > MAX_BAR_H + 0.001) continue
      points.push(-HALF_W - 0.6, y, z, AXIS_X + 0.3, y, z)

      const label = this.addLabel(data.format(tick), {
        size: 26,
        weight: 500,
        color: INK,
        mono: true,
        halo: HALO,
      })
      label.sprite.position.set(TICK_X, y, z)
      this.scene.add(label.sprite)
      this.axisLabels.push(label)
    }

    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
    this.guides = new LineSegments(geometry, this.guideMaterial)
    this.scene.add(this.guides)

    const unit = this.addLabel(data.unit, {
      size: 26,
      weight: 600,
      color: INK,
      wrap: 115,
      halo: HALO,
    })
    unit.sprite.position.set(TICK_X + 0.1, MAX_BAR_H + 1.6, z)
    this.scene.add(unit.sprite)
    this.axisLabels.push(unit)
  }

  private clearAxis() {
    if (this.guides) {
      this.scene.remove(this.guides)
      this.guides.geometry.dispose()
      this.guides = null
    }
    for (const label of this.axisLabels) {
      this.scene.remove(label.sprite)
      label.dispose()
      const at = this.labels.indexOf(label)
      if (at !== -1) this.labels.splice(at, 1)
    }
    this.axisLabels = []
  }

  /* --------------------------------------------------------------- frame */

  /**
   * One frame. `frac` is the shared playhead — the same continuous year the
   * globe and every chart read — so play, pause, a drag of the slider and a
   * jump in from another view all arrive here as one number, and the rows
   * grow, shrink and settle along the same path whichever of them moved it.
   */
  update(frac: number) {
    this.frac = frac

    let grew = false
    for (const column of this.columns) {
      const meshes = this.bars.get(column.code)!
      const heights = this.heights.get(column.code)!
      for (let r = 0; r < ROWS; r++) {
        const reveal = clamp((frac - (DEPTH_YEARS[r] - GROW_SPAN)) / GROW_SPAN, 0, 1)
        const target = easeOut(reveal) * heights[r]
        const mesh = meshes[r]
        if (Math.abs(mesh.scale.y - target) < 1e-5) continue
        mesh.scale.y = Math.max(target, 0.0001)
        mesh.position.y = mesh.scale.y / 2
        mesh.visible = target > 0.002
        grew = true
      }
    }
    if (grew) {
      this.dirty = true
      this.shadowsStale = true
    }

    // Both are asked unconditionally: each reports whether it moved the
    // camera, and `update` also drives the orbit damping, which has to be
    // stepped on every frame it is still settling on.
    if (this.applyTween()) this.dirty = true
    if (this.orbit.update()) this.dirty = true

    if (!this.dirty) return
    this.dirty = false
    this.renderer.shadowMap.needsUpdate = this.shadowsStale
    this.shadowsStale = false
    this.renderer.render(this.scene, this.camera)
  }

  /* --------------------------------------------------------------- hover */

  private handleOrbitStart = () => {
    this.userMoved = true
    this.tween = null
    this.dirty = true
  }

  private handlePointerMove = (event: PointerEvent) => {
    const box = this.renderer.domElement.getBoundingClientRect()
    if (box.width === 0 || box.height === 0) return
    this.pointer = { x: event.clientX - box.left, y: event.clientY - box.top }
    this.raycaster.setFromCamera(
      new Vector2(
        (this.pointer.x / box.width) * 2 - 1,
        -(this.pointer.y / box.height) * 2 + 1,
      ),
      this.camera,
    )
    const hit = this.raycaster.intersectObjects(this.pickable, true)[0]
    const data = hit?.object.userData as { code?: string; row?: number } | undefined
    this.setHover(data?.code ?? null, data?.row ?? -1)
  }

  private handlePointerLeave = () => {
    this.pointer = null
    this.setHover(null, -1)
  }

  /**
   * Picks a province, and the year to read off it.
   *
   * A bar names its own year. A figure does not, so it reports the furthest
   * row that has actually risen — the frontier the animation has reached —
   * which is the year the reader is looking at anyway.
   */
  private setHover(code: string | null, row: number) {
    if (code !== this.hovered) {
      this.hovered = code
      this.applyHighlight()
    }

    if (!code || !this.pointer) {
      this.onHover(null)
      return
    }
    const column = this.columns.find((c) => c.code === code)
    if (!column) return
    const index = row >= 0 ? row : this.frontierRow()
    this.onHover({
      code,
      name: column.name,
      da: column.da,
      color: column.color,
      year: DEPTH_YEARS[index],
      value: this.values.get(code)![index],
      x: this.pointer.x,
      y: this.pointer.y,
    })
  }

  /** The furthest row the playhead has brought at least halfway up. */
  private frontierRow() {
    let found = 0
    for (let r = 0; r < ROWS; r++) {
      if (this.frac >= DEPTH_YEARS[r] - GROW_SPAN / 2) found = r
    }
    return found
  }

  private applyHighlight() {
    const hovered = this.hovered
    for (const [code, palette] of this.palettes) {
      const lit = hovered === null || hovered === code
      palette.bar.color.copy(lit ? palette.barBase : palette.barDim)
      palette.body.color.copy(lit ? palette.bodyBase : palette.bodyDim)
      palette.limb.color.copy(lit ? palette.limbBase : palette.limbDim)
      palette.bar.emissiveIntensity = hovered === code ? 0.16 : 0
      this.nameLabels.get(code)?.setOpacity(lit ? 1 : 0.26)
    }
    this.renderer.domElement.style.cursor = hovered ? 'pointer' : 'grab'
    this.dirty = true
  }

  /* -------------------------------------------------------------- camera */

  /**
   * The opening view at the current aspect: where to look, and from how far.
   *
   * Solved against the real projection, not an orthographic stand-in for it.
   * The landscape is about twenty-five units deep along the line of sight and
   * the camera sits some thirty from it, so a point at the near edge is
   * magnified half again as much as one at the far edge — far too much for
   * the flat approximation that a support-function fit assumes, which is what
   * put the near rank of province names below the bottom of the plot while
   * leaving a wide margin above the far one.
   *
   * So: put a scratch camera at a first guess, project every content point
   * through it, slide the target until the resulting rectangle is centred in
   * clip space, and scale the distance until the rectangle fits. Each pass
   * leaves the error much smaller than the last, and a handful of passes over
   * thirty points costs nothing — this runs on a resize, not on a frame.
   */
  private frame(): { target: Vector3; distance: number } {
    const dir = new Vector3().setFromSpherical(
      new Spherical(1, DEFAULT_PHI, DEFAULT_THETA),
    )
    const forward = dir.clone().negate()
    const right = new Vector3().crossVectors(forward, WORLD_UP).normalize()
    const up = new Vector3().crossVectors(right, forward).normalize()

    const aspect = Math.max(this.camera.aspect, 0.2)
    const halfV = Math.tan(((FOV * Math.PI) / 180) / 2)
    const scratch = new PerspectiveCamera(FOV, aspect, 0.5, 400)
    const target = new Vector3(0, MAX_BAR_H / 2, 0)
    let distance = 40
    const ndc = new Vector3()

    for (let pass = 0; pass < 6; pass++) {
      scratch.position.copy(target).addScaledVector(dir, distance)
      scratch.lookAt(target)
      scratch.updateMatrixWorld(true)

      let minX = Number.POSITIVE_INFINITY
      let maxX = Number.NEGATIVE_INFINITY
      let minY = Number.POSITIVE_INFINITY
      let maxY = Number.NEGATIVE_INFINITY
      for (const point of CONTENT_POINTS) {
        ndc.copy(point).project(scratch)
        if (ndc.x < minX) minX = ndc.x
        if (ndc.x > maxX) maxX = ndc.x
        if (ndc.y < minY) minY = ndc.y
        if (ndc.y > maxY) maxY = ndc.y
      }

      // Clip space is [-1, 1] on both axes; one unit of it is this much world
      // at the distance the target sits.
      const worldPerNdcY = halfV * distance
      const worldPerNdcX = worldPerNdcY * aspect
      target
        .addScaledVector(right, ((minX + maxX) / 2) * worldPerNdcX)
        .addScaledVector(up, ((minY + maxY) / 2) * worldPerNdcY)

      distance *= Math.max((maxX - minX) / 2, (maxY - minY) / 2) * FIT
    }

    return {
      target,
      distance: clamp(distance, this.orbit.minDistance, this.orbit.maxDistance),
    }
  }

  private currentSpherical() {
    return new Spherical().setFromVector3(
      this.camera.position.clone().sub(this.orbit.target),
    )
  }

  private placeCamera(spherical: Spherical) {
    spherical.makeSafe()
    this.camera.position
      .copy(this.orbit.target)
      .add(new Vector3().setFromSpherical(spherical))
    this.camera.lookAt(this.orbit.target)
    this.orbit.update()
  }

  private moveCamera(to: Spherical, ms = MS) {
    if (ms === 0 || prefersReducedMotion()) {
      this.placeCamera(to)
      this.tween = null
      return
    }
    this.tween = { from: this.currentSpherical(), to, t0: performance.now(), ms }
  }

  /** Advances a camera move, if one is in flight. True if the camera moved. */
  private applyTween() {
    const tween = this.tween
    if (!tween) return false
    const k = clamp((performance.now() - tween.t0) / tween.ms, 0, 1)
    const e = easeOut(k)
    this.placeCamera(
      new Spherical(
        lerp(tween.from.radius, tween.to.radius, e),
        lerp(tween.from.phi, tween.to.phi, e),
        lerp(tween.from.theta, tween.to.theta, e),
      ),
    )
    if (k >= 1) this.tween = null
    return true
  }

  /** Turns the camera around the composition. Positive goes to the right. */
  rotate(radians: number) {
    this.userMoved = true
    const next = this.currentSpherical()
    next.theta += radians
    this.moveCamera(next)
  }

  /** Multiplies the camera distance, eased, within the orbit's own limits. */
  zoomBy(factor: number) {
    this.userMoved = true
    const next = this.currentSpherical()
    next.radius = clamp(
      next.radius * factor,
      this.orbit.minDistance,
      this.orbit.maxDistance,
    )
    this.moveCamera(next)
  }

  /** Back to the opening three-quarter view. */
  resetView() {
    this.openingView(700)
    // Cleared after the move is queued, so the tween it just set is the one a
    // resize mid-flight would otherwise overwrite.
    this.userMoved = false
  }

  /** Puts the camera where the page opens it, optionally easing there. */
  private openingView(ms: number) {
    const { target, distance } = this.frame()
    this.orbit.target.copy(target)
    this.moveCamera(new Spherical(distance, DEFAULT_PHI, DEFAULT_THETA), ms)
  }

  resize(width: number, height: number) {
    if (width === 0 || height === 0) return
    this.renderer.setSize(width, height)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.dirty = true
    this.shadowsStale = true
    /*
      A resize re-frames the scene only while the camera is still where it
      opened. Once the reader has moved it, the framing is theirs: turning a
      phone, or opening the drawer, must not throw away the angle they chose.
    */
    if (!this.userMoved && !this.tween) this.openingView(0)
  }

  dispose() {
    const canvas = this.renderer.domElement
    canvas.removeEventListener('pointermove', this.handlePointerMove)
    canvas.removeEventListener('pointerleave', this.handlePointerLeave)
    this.orbit.removeEventListener('start', this.handleOrbitStart)
    this.orbit.dispose()
    this.clearAxis()
    for (const label of this.labels) label.dispose()
    this.labels.length = 0

    this.scene.traverse((object) => {
      const geometry = (object as Partial<Mesh>).geometry
      geometry?.dispose()
    })
    this.barGeometry.dispose()
    this.guideMaterial.dispose()
    for (const palette of this.palettes.values()) {
      palette.bar.dispose()
      palette.body.dispose()
      palette.limb.dispose()
    }
    disposeFigureGeometry()
    this.scene.clear()
    this.renderer.dispose()
    canvas.remove()
  }
}
