import {
  BoxGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  SphereGeometry,
} from 'three'

/**
 * The figure standing at the head of each province's column.
 *
 * Deliberately plain: a head, a torso, two arms, two legs and two feet, all
 * from primitives, in the province's own colour. It is there to say "this
 * column is a place where people live, and this is what a home costs them in
 * years of their income" — so it has to read as a person at a glance and then
 * get out of the way. No face, no gesture, nothing that would turn the
 * landscape behind it into a cartoon.
 *
 * It faces −Z, which is into the data: 1995 stands immediately in front of it
 * and 2024 at the far end. The feet point that way too, which is what makes
 * the direction readable from the elevated three-quarter camera — a
 * symmetrical figure would be facing either way.
 */

/** Natural height of the figure as built, before `SCALE`. */
const NATURAL_H = 1.95

/** World height of a figure. The tallest bar is about three of these. */
const FIGURE_H = 2.7

const SCALE = FIGURE_H / NATURAL_H

/* One geometry per part, shared by all eleven figures. */
const LEG = new CapsuleGeometry(0.105, 0.52, 4, 14)
const FOOT = new BoxGeometry(0.2, 0.1, 0.36)
const TORSO = new CapsuleGeometry(0.27, 0.46, 6, 18)
const ARM = new CapsuleGeometry(0.082, 0.46, 4, 12)
const NECK = new CylinderGeometry(0.088, 0.088, 0.12, 12)
const HEAD = new SphereGeometry(0.285, 24, 18)

/** Frees the shared geometries. Only on teardown of the whole page. */
export function disposeFigureGeometry() {
  for (const g of [LEG, FOOT, TORSO, ARM, NECK, HEAD]) g.dispose()
}

function part(
  geometry: BoxGeometry | CapsuleGeometry | CylinderGeometry | SphereGeometry,
  material: Material,
  x: number,
  y: number,
  z = 0,
) {
  const mesh = new Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  // Figures stand on the slab and never under a bar, so they take light but
  // are not worth a second shadow-map lookup.
  mesh.receiveShadow = false
  return mesh
}

export function makeFigure(body: Material, limb: Material): Group {
  const group = new Group()

  for (const side of [-1, 1]) {
    group.add(part(LEG, limb, 0.135 * side, 0.44))
    group.add(part(FOOT, limb, 0.135 * side, 0.05, -0.1))

    // Hands a little forward of the hips: the one piece of posture here, and
    // the second cue that the figure is looking down its own column.
    const arm = part(ARM, limb, 0.345 * side, 1.14, -0.05)
    // Positive about X swings the *lower* end of the capsule towards −Z, so
    // the hands come forward and the shoulders back. Negative does the
    // opposite, and the figure reads as looking away from its own data.
    arm.rotation.set(0.2, 0, 0.11 * side)
    group.add(arm)
  }

  group.add(part(TORSO, body, 0, 1.12))
  group.add(part(NECK, limb, 0, 1.47))
  group.add(part(HEAD, body, 0, 1.66))

  group.scale.setScalar(SCALE)
  return group
}
