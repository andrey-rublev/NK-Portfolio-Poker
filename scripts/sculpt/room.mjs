/**
 * The furniture and the people in the background. The people come in plain
 * white, one mesh per garment, so the page can dress each one differently.
 */
import * as THREE from 'three'
import { Clay, ball, block, egg, limb, smax, smooth } from './sdf.mjs'
import { FLOOR_Y, hairClay, handLayers, headClay, hex, legLayers, torsoClay } from './people.mjs'

/* ---- The high-top chair, in the players' units ---- */

export function buildChair() {
  const hide = hex('#7d4426')
  const seat = new Clay()
    .add(block([0, -0.035, 0.03], [0.345, 0.05, 0.31], 0.045), 0.01)
    .add(egg([0, 0.0, 0.03], [0.31, 0.052, 0.28]), 0.05)
  // Piping round the seat's edge.
  seat.shape((d, x, y) => d - 0.007 * smooth(0.012, 0.0, Math.abs(y + 0.028)) * (Math.abs(x) > 0.2 ? 1 : 0.9))

  // A curved, buttoned back that wraps round the sitter.
  const R = 0.43
  const back = new Clay().add((x, y, z) => {
    const zz = z - 0.05
    const a = Math.atan2(x, -zz)
    const lean = (y - 0.2) * 0.1
    const top = 0.73 - 0.24 * smooth(0.45, 1.3, Math.abs(a))
    const w = 0.105
    const u = a * R
    const tuft = Math.pow(Math.abs(Math.sin(((u + y) / w) * Math.PI * 0.5) * Math.sin(((u - y) / w) * Math.PI * 0.5)), 0.45)
    const inside = Math.hypot(x, zz) < R + lean ? 1 : 0
    const thick = 0.04 + inside * tuft * 0.017 * smooth(top, top - 0.09, y)
    const wall = Math.abs(Math.hypot(x, zz) - R - lean) - thick
    const h = Math.max(y - top, 0.1 - y)
    const side = (Math.abs(a) - 1.32) * R
    return smax(smax(wall, h, 0.05), side, 0.05)
  }, 0.01)
  // A rolled top edge.
  back.add((x, y, z) => {
    const zz = z - 0.05
    const a = Math.atan2(x, -zz)
    const top = 0.73 - 0.24 * smooth(0.45, 1.3, Math.abs(a))
    const c = Math.min(Math.abs(a), 1.28) * Math.sign(a)
    const q = [Math.sin(c) * (R + 0.053), -Math.cos(c) * (R + 0.053)]
    return Math.hypot(x - q[0], y - top + 0.03, zz - q[1]) - 0.047
  }, 0.02)

  const brass = hex('#c39a4a')
  const iron = hex('#241a15')
  const post = FLOOR_Y
  const turned = (pts, color, mat = 'metal') => ({ geom: new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 36), mat, bone: 0, color })
  const layers = [
    { mat: 'leather', clay: seat, lo: [-0.4, -0.12, -0.32], hi: [0.4, 0.08, 0.38], cell: 0.013, color: () => hide, tris: 1800 },
    { mat: 'leather', clay: back, lo: [-0.55, 0.05, -0.56], hi: [0.55, 0.8, 0.2], cell: 0.0125, color: () => hide, tris: 6500 },
    turned([[0.001, -0.1], [0.27, -0.1], [0.275, -0.085], [0.27, -0.07], [0.001, -0.07]], brass),
    turned([[0.345, post], [0.345, post + 0.015], [0.33, post + 0.035], [0.2, post + 0.055], [0.07, post + 0.1], [0.045, post + 0.18], [0.045, -0.84], [0.06, -0.76], [0.042, -0.7], [0.042, -0.24], [0.06, -0.16], [0.12, -0.1]], iron, 'gloss'),
    { geom: new THREE.TorusGeometry(0.25, 0.018, 10, 44).rotateX(Math.PI / 2), at: [0, -0.8, 0], mat: 'metal', bone: 0, color: brass },
  ]
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + 0.5
    layers.push({ geom: new THREE.CylinderGeometry(0.011, 0.011, 0.24, 8).rotateZ(Math.PI / 2).rotateY(-a), at: [Math.cos(a) * 0.13, -0.8, Math.sin(a) * 0.13], mat: 'metal', bone: 0, color: brass })
  }
  for (const s of [-1, 1]) layers.push({ geom: new THREE.CylinderGeometry(0.02, 0.02, 0.24, 10).rotateX(-0.1), at: [s * 0.24, 0.02, -0.33], mat: 'metal', bone: 0, color: brass })
  return layers
}

/* ---- People in the background ---- */

const WHITE = () => [1, 1, 1]
const INK = [0.07, 0.05, 0.05]
const PLAIN = { build: 1, skin: '#ffffff', pants: '#ffffff', shoes: '#ffffff' }

/** A head with its eyes painted on, and its hair, placed at `pos`. */
function headLayers(kind, pos, mat = 'skin', s = 1) {
  const xf = { pos, rot: [0, 0, 0], s }
  const eyes = (x, y, z) => (z > 0 && Math.hypot((Math.abs(x) - 0.098) / 0.034, (y + 0.012) / 0.044) < 1 ? INK : [1, 1, 1])
  return [
    { mat, clay: headClay(), xf, lo: [-0.34, -0.5, -0.3], hi: [0.34, 0.32, 0.33], cell: 0.014, tris: 1000, color: eyes },
    { mat: 'hair', clay: hairClay(kind), xf, lo: [-0.38, -0.54, -0.36], hi: [0.38, 0.5, 0.36], cell: 0.015, tris: 700, color: WHITE },
  ]
}
const plain = (layer, mat, tris) => ({ ...layer, mat, tris, cell: layer.cell * 1.5, color: WHITE })
const body = (mat, clay, tris) => ({ mat, clay, lo: [-0.6, -0.04, -0.32], hi: [0.6, 1.2, 0.66], cell: 0.017, color: WHITE, tris })

export function buildSeated(long) {
  const [legs, shoes] = legLayers(PLAIN)
  return [
    ...headLayers(long ? 'long' : 'crop', [0, 1.385, 0.03]),
    ...handLayers(PLAIN).map((h) => plain(h, 'skin', 260)),
    body('top', torsoClay(1, { puff: 0.01 }), 1100), plain(legs, 'legs', 420), plain(shoes, 'shoes', 220),
  ]
}

/** A dealer: a seated player's upper body on standing legs. */
export function buildDealer() {
  const vest = torsoClay(1, { puff: 0.018, sleeve: 'short' })
    .shape((d, x, y, z) => smax(smax(smax(d, Math.abs(x) - 0.2, 0.02), y - 1.0, 0.02), z > 0 ? 0.3 * (y - 0.68) - Math.abs(x) : -1, 0.01))
  const bow = new Clay().add(ball([0, 0.99, 0.18], 0.02), 0.01)
  for (const s of [-1, 1]) bow.add(egg([s * 0.045, 0.99, 0.175], [0.036, 0.03, 0.018]), 0.01)
  const legs = new Clay().add(egg([0, 0.18, -0.02], [0.21, 0.16, 0.17]), 0.02)
  const floor = -(1.055 + 0.842) + 0.455 // feet, at the height the page stands them
  for (const s of [-1, 1]) legs.add(limb([s * 0.1, 0.12, -0.02], [s * 0.12, floor + 0.08, -0.02], 0.115, 0.08), 0.05)
  return [
    ...headLayers('swept', [0, 1.385, 0.03]),
    ...handLayers(PLAIN).map((h) => plain(h, 'skin', 260)),
    body('top', torsoClay(1), 1000),
    { ...body('vest', vest, 700), lo: [-0.32, 0.0, -0.3], hi: [0.32, 1.14, 0.3] },
    { mat: 'bow', clay: bow, lo: [-0.1, 0.94, 0.12], hi: [0.1, 1.04, 0.22], cell: 0.01, color: WHITE, tris: 160 },
    { mat: 'legs', clay: legs, lo: [-0.28, floor, -0.22], hi: [0.28, 0.36, 0.2], cell: 0.022, color: WHITE, tris: 300 },
  ]
}

/** A walker's parts, each with its joint at the origin, hanging down or standing up from it. */
export function buildWalker() {
  const part = (mat, clay, r, lo, hi, tris, color = WHITE) => ({ mat, clay, lo: [-r, lo, -r], hi: [r, hi, r], cell: 0.016, color, tris })
  const torso = new Clay()
    .add(egg([0, 0.06, -0.01], [0.185, 0.17, 0.145]), 0.02)
    .add(egg([0, 0.34, 0], [0.18, 0.25, 0.135]), 0.1)
    .add(egg([0, 0.62, -0.005], [0.225, 0.22, 0.15]), 0.1)
    .add(limb([-0.2, 0.75, -0.01], [0.2, 0.75, -0.01], 0.075), 0.08)
    .add(limb([0, 0.8, -0.02], [0, 0.9, -0.02], 0.115, 0.108), 0.05)
  torso.shape((d, x, y, z) => d - 0.008 * smooth(0.02, 0, Math.abs(y + 0.04)) + (z > 0 ? 0.006 * smooth(0.012, 0, Math.abs(x)) : 0))
  const upper = new Clay().add(limb([0, 0, 0], [0, -0.38, 0], 0.085, 0.066), 0.01)
  const fore = new Clay().add(limb([0, 0, 0], [0, -0.31, 0.01], 0.067, 0.052), 0.01)
  const hand = new Clay()
    .add(egg([0, -0.4, 0.02], [0.026, 0.062, 0.043]), 0.01)
    .add(limb([0, -0.43, 0.02], [0, -0.5, 0.035], 0.026, 0.016), 0.02)
    .add(limb([0, -0.36, 0.04], [0, -0.43, 0.07], 0.016, 0.012), 0.015)
  const thigh = new Clay().add(limb([0, 0, 0], [0, -0.52, 0], 0.115, 0.082), 0.01)
  const shin = new Clay().add(limb([0, 0, 0], [0, -0.52, 0], 0.083, 0.062), 0.01)
  const shoe = new Clay().add(egg([0, -0.575, 0.06], [0.055, 0.045, 0.135]), 0.01).add(limb([0, -0.52, 0], [0, -0.57, 0], 0.05), 0.04).cut((x, y) => y + 0.61, 0.01)
  return [
    part('torso', torso, 0.36, -0.2, 1.05, 800),
    // The head sits on the neck, relative to the hips.
    ...headLayers('crop', [0, 1.17, 0.02], 'head', 0.92),
    part('upperArm', upper, 0.12, -0.5, 0.12, 160),
    part('foreArm', fore, 0.1, -0.42, 0.1, 150),
    part('hand', hand, 0.1, -0.54, -0.3, 160),
    part('thigh', thigh, 0.16, -0.66, 0.16, 180),
    part('shin', shin, 0.12, -0.62, 0.12, 170),
    { ...part('shoe', shoe, 0.22, -0.64, -0.44, 160) },
  ]
}
