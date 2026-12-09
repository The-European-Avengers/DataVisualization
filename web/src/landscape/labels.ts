import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
} from 'three'

/**
 * Text in the 3D scene, as billboarded canvas sprites.
 *
 * The alternative — projecting anchor points to screen space and laying HTML
 * over the canvas — needs a React render per frame for every label, and the
 * camera here is free to orbit, so that is thirty renders a second of eleven
 * province names. A sprite is drawn by the same pass as the bars, stays
 * legible from any angle because it always faces the camera, and costs
 * nothing per frame.
 */

/**
 * Canvas pixels per world unit: what turns a font size into a sprite scale.
 *
 * Tuned against the default framing, where the scene is about twenty world
 * units tall in a plot four hundred and some pixels high. A label is chrome,
 * so it wants to land near the 11-13px the SVG charts use for their ticks,
 * and at this ratio the year markers and the axis figures do.
 */
const UNIT = 38

/**
 * Supersampling. The camera can come close enough that one world unit covers
 * a few hundred screen pixels, and a texture authored at 1x is visibly soft
 * there; mipmapping takes care of the other direction.
 */
const SS = 2

/** Padding around the glyphs, in canvas pixels at 1x — room for the halo. */
const PAD = 5

export interface LabelStyle {
  /** Font size in canvas pixels at 1x. One line is `size * 1.2 / UNIT` tall. */
  size?: number
  weight?: number
  color?: string
  /** Tabular figures for anything numeric, as everywhere else in the product. */
  mono?: boolean
  /** Wrap width in canvas pixels at 1x. 0 never wraps. */
  wrap?: number
  /**
   * A paper-coloured outline behind the glyphs, so a label stays readable
   * where it crosses a bar. The same trick as `paint-order: stroke` on the
   * SVG charts.
   */
  halo?: string
  /**
   * Anchor the sprite by its foot rather than its middle.
   *
   * What this is for: a label standing on the ground is depth-tested like
   * everything else, so whatever hangs below the surface is drawn behind it
   * and disappears — and how much hangs below depends on how many lines the
   * text wrapped onto, which the caller does not know. Anchoring by the foot
   * puts the whole of it above the ground whatever its height, so the third
   * line of "West and South Zealand" is not swallowed by the slab.
   */
  foot?: boolean
}

const FAMILY = {
  sans: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  mono: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
} as const

/** Greedy word wrap against a measured width. */
function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const words = text.split(' ')
  const lines: string[] = []
  let line = words[0] ?? ''
  for (const word of words.slice(1)) {
    const next = `${line} ${word}`
    if (ctx.measureText(next).width <= width) line = next
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}

/**
 * One piece of scene text. The sprite is stable for the label's lifetime —
 * callers position it once — while the texture behind it is redrawn whenever
 * the text changes, or when the web fonts finally arrive.
 */
export class Label {
  readonly sprite: Sprite
  private text: string
  private readonly style: LabelStyle

  constructor(text: string, style: LabelStyle = {}) {
    this.text = text
    this.style = style
    this.sprite = new Sprite(
      new SpriteMaterial({
        transparent: true,
        // Labels are chrome, not geometry: they must not punch holes in the
        // depth buffer that the bars behind them then fail to fill.
        depthWrite: false,
        // And they are never fogged. The year markers sit at the far end of
        // the scene, which is exactly where the fog is thickest, and a legend
        // that fades out with distance is a legend that cannot be read.
        fog: false,
      }),
    )
    if (style.foot) this.sprite.center.set(0.5, 0)
    this.draw()
  }

  setText(text: string) {
    if (text === this.text) return
    this.text = text
    this.draw()
  }

  /** Redraws at the current text — used once the web fonts have loaded. */
  redraw() {
    this.draw()
  }

  setOpacity(value: number) {
    ;(this.sprite.material as SpriteMaterial).opacity = value
  }

  dispose() {
    const material = this.sprite.material as SpriteMaterial
    material.map?.dispose()
    material.dispose()
  }

  private draw() {
    const {
      size = 32,
      weight = 500,
      color = '#52514e',
      mono = false,
      wrap = 0,
      halo,
    } = this.style

    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const font = `${weight} ${size * SS}px ${mono ? FAMILY.mono : FAMILY.sans}`

    // Measured on a throwaway context first: setting canvas.width resets every
    // drawing property, so the font has to be applied again afterwards anyway.
    ctx.font = font
    const lines = wrap ? wrapText(ctx, this.text, wrap * SS) : [this.text]
    const lineHeight = size * SS * 1.22
    const pad = PAD * SS
    const width = Math.ceil(
      Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2,
    )
    const height = Math.ceil(lineHeight * lines.length + pad * 2)

    canvas.width = width
    canvas.height = height
    ctx.font = font
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    lines.forEach((line, i) => {
      const y = pad + lineHeight * (i + 0.5)
      if (halo) {
        ctx.strokeStyle = halo
        ctx.lineWidth = 4 * SS
        ctx.strokeText(line, width / 2, y)
      }
      ctx.fillStyle = color
      ctx.fillText(line, width / 2, y)
    })

    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 4
    texture.minFilter = LinearMipmapLinearFilter
    texture.magFilter = LinearFilter

    const material = this.sprite.material as SpriteMaterial
    material.map?.dispose()
    material.map = texture
    material.needsUpdate = true
    this.sprite.scale.set(width / (UNIT * SS), height / (UNIT * SS), 1)
  }
}
