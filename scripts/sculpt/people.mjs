/**
 * The players: smooth, simple figures, like vinyl toys. Big
 * round heads, button eyes, a small smile, chunky hands, and clothes that are
 * plain shapes in clear colours. Nothing here tries to look real.
 *
 * They are sculpted in "figure units": facing +z, the seat at y = 0, hands on
 * the table's rail. A figure is a list of layers, each meshed on its own.
 */
import * as THREE from 'three'
import { Clay, ball, block, clamp, egg, limb, mix, place, placer, ring, smax, smooth, strand } from './sdf.mjs'

/** Joints. A and B are the sides at +x and -x. */
export const BONE = {
  hips: 0, chest: 1, neck: 2, head: 3,
  upperA: 4, foreA: 5, handA: 6, upperB: 7, foreB: 8, handB: 9,
  eyeA: 10, eyeB: 11, brow: 12, mouth: 13,
}
export const FLOOR_Y = (-3.7 + 0.35) / 1.95

export const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], clamp(t, 0, 1)))
const dim = (c, t) => c.map((v) => v * (1 - t))
const lerp3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t))

/* ---- Head: its own frame, centred in the skull ---- */

const HEAD = [0.272, 0.28, 0.258]
const HEAD_AT = { pos: [0, 1.385, 0.03], rot: [-0.06, 0, 0], s: 1 }
const EYE = { x: 0.098, y: -0.012 }
const skull = egg([0, 0, 0], HEAD)

export function headClay() {
  const c = new Clay()
    .add(skull, 0.01, BONE.head)
    // Fuller cheeks, so the face is a soft pear rather than an egg.
    .add(egg([0, -0.09, 0.02], [0.25, 0.175, 0.225]), 0.12, BONE.head)
    .add(egg([0, -0.055, 0.262], [0.03, 0.025, 0.028]), 0.02, BONE.head)
  for (const s of [-1, 1]) c.add(egg([s * 0.272, -0.03, -0.005], [0.03, 0.055, 0.045]), 0.02, BONE.head)
  c.add(limb([0, -0.2, -0.02], [0, -0.31, -0.025], 0.095), 0.03, BONE.neck)
  c.add(limb([0, -0.32, -0.025], [0, -0.42, -0.025], 0.1), 0.03, BONE.chest)
  return c
}

/** How far forward the face is at (x, y). */
function faceZ(clay, x, y) {
  let z = 0.4
  for (let i = 0; i < 80; i += 1) {
    const d = clay.dist(x, y, z)
    if (d < 0.0004) break
    z -= d * 0.7
  }
  return z
}

/** Where the hair stops: high over the forehead, down to the nape behind. */
const hairline = (x, z, front = 0.135) => mix(front, -0.19, smooth(0.75, 2.1, Math.abs(Math.atan2(x, z))))

/** A smooth cap of hair, `thick` deep. */
function cap(thick, front) {
  return (x, y, z) => smax(skull(x, y, z) - thick, hairline(x, z, front) - y, 0.03)
}

export function hairClay(kind) {
  const c = new Clay()
  const B = BONE.head
  if (kind === 'crop') {
    // A tousled fringe: a few fat locks swept to one side.
    c.add(cap(0.036), 0.01, B)
    for (const [x0, x1, y1, r] of [[-0.02, -0.17, 0.135, 0.052], [0.05, -0.07, 0.125, 0.056], [0.12, 0.05, 0.125, 0.054], [0.18, 0.16, 0.12, 0.046]])
      c.add(limb([x0, 0.265, 0.08], [x1, y1, 0.232 - Math.abs(x1) * 0.35], r, r * 0.55), 0.02, B)
  } else if (kind === 'swept') {
    // A side parting, combed over in three broad waves.
    c.add(cap(0.03), 0.01, B)
    for (const [z, r, h] of [[0.15, 0.068, 0.215], [0.06, 0.074, 0.262], [-0.05, 0.074, 0.27]])
      c.add(strand([[0.13, h - 0.02, z, r * 0.7], [0, h + 0.025, z + 0.015, r], [-0.15, h - 0.055, z, r * 0.85], [-0.225, h - 0.15, z - 0.03, r * 0.5]]), 0.085, B)
  } else if (kind === 'curls') {
    c.add(cap(0.03, 0.15), 0.01, B)
    const n = 92
    for (let i = 0; i < n; i += 1) {
      const y = 1 - (i / (n - 1)) * 1.45
      const r = Math.sqrt(Math.max(0, 1 - y * y))
      const a = i * 2.39996
      const p = [Math.cos(a) * r * 0.285, y * 0.3 + 0.015, Math.sin(a) * r * 0.27]
      if (p[1] < hairline(p[0], p[2], 0.2) + 0.02) continue
      c.add(ball(p, 0.056 + 0.01 * Math.sin(i * 5.3)), 0.012, B)
    }
  } else if (kind === 'bun') {
    c.add(cap(0.03, 0.15), 0.01, B)
    // Parted in the middle and drawn back.
    c.shape((d, x, y, z) => d + 0.012 * smooth(0.014, 0, Math.abs(x)) * smooth(-0.05, 0.1, z))
    c.add(ball([0, 0.345, -0.07], 0.105), 0.015, B)
    c.add(ring([0, 0.268, -0.055], 0.06, 0.022), 0.01, B)
    for (const s of [-1, 1]) c.add(strand([[s * 0.2, 0.13, 0.17, 0.02], [s * 0.262, 0.0, 0.11, 0.024], [s * 0.262, -0.13, 0.085, 0.01]]), 0.02, B)
  } else {
    // Long: falls behind the shoulders, with a lock in front of each ear.
    c.add(cap(0.032), 0.01, B)
    c.add(egg([0, -0.13, -0.12], [0.265, 0.3, 0.165]), 0.06, B)
    c.add(egg([0, -0.37, -0.15], [0.205, 0.15, 0.1]), 0.09, B)
    for (const s of [-1, 1]) c.add(strand([[s * 0.225, 0.12, 0.12, 0.034], [s * 0.283, -0.05, 0.075, 0.044], [s * 0.27, -0.25, 0.05, 0.042], [s * 0.245, -0.37, 0.05, 0.02]]), 0.03, B)
    // Broad waves running down it, and ends that taper.
    c.shape((d, x, y, z) => (d > 0.06 ? d : d + 0.005 * smooth(0.12, -0.1, y) * (1 + Math.sin(Math.atan2(x, z + 0.05) * 15 + Math.sin(y * 9) * 0.7))))
  }
  return c
}

/** A full, short beard with the mouth left clear. */
function beardClay() {
  return new Clay().add((x, y, z) => {
    const a = Math.abs(Math.atan2(x, z))
    const d = smax(egg([0, -0.09, 0.02], [0.25, 0.175, 0.225])(x, y, z) - 0.03, skull(x, y, z) - 0.05, 0.02)
    const top = mix(-0.088, 0.05, smooth(0.3, 1.35, a))
    return smax(smax(d, y - top, 0.02), (a - 1.62) * 0.25, 0.02)
  }, 0.01, BONE.head).cut(egg([0, -0.13, 0.26], [0.062, 0.03, 0.09]), 0.015)
}

/** Eyes, brows, mouth. */
function faceLayers(p, face, xf) {
  const out = []
  const ink = hex('#1b1411')
  for (const s of [-1, 1]) {
    if (p.accessory === 'sunglasses') break
    const bone = s > 0 ? BONE.eyeA : BONE.eyeB
    const z = faceZ(face, s * EYE.x, EYE.y)
    const eye = new THREE.SphereGeometry(1, 24, 18).scale(0.031, 0.042, 0.014).rotateY(s * 0.36)
    out.push({ geom: eye, at: [s * EYE.x, EYE.y, z], mat: 'eye', bone, color: ink, xf })
    out.push({ geom: new THREE.SphereGeometry(0.0105, 12, 10).scale(1, 1, 0.5), at: [s * EYE.x + 0.01, EYE.y + 0.016, z + 0.0135], mat: 'eye', bone, color: [1, 1, 1], xf })
  }
  const brows = new Clay()
  for (const s of [-1, 1]) brows.add(strand([-1, 0, 1].map((t) => {
    const x = s * (EYE.x + t * 0.034)
    const y = EYE.y + 0.082 - t * t * 0.009
    return [x, y, faceZ(face, x, y) + 0.001, 0.0098 * (p.browWeight ?? 1)]
  })), 0.005, BONE.brow)
  if (p.accessory !== 'cap' && p.accessory !== 'sunglasses') out.push({ mat: 'hair', clay: brows, xf, lo: [-0.17, 0.03, 0.1], hi: [0.17, 0.14, 0.3], cell: 0.0055, tris: 400, color: () => dim(hex(p.hairColor), 0.15) })

  const wide = p.smile ?? 0.045
  const mouthY = p.beard ? -0.128 : -0.122
  const mouth = new Clay().add(strand([-1, -0.5, 0, 0.5, 1].map((t) => {
    const x = t * wide
    const y = mouthY + t * t * wide * 0.42
    return [x, y, faceZ(face, x, y) + 0.001, 0.0078]
  })), 0.004, BONE.mouth)
  out.push({ mat: 'skin', clay: mouth, xf, lo: [-0.09, -0.16, 0.1], hi: [0.09, -0.07, 0.3], cell: 0.0045, tris: 360, color: () => hex(p.mouth) })
  return out
}

/** A stiff peak reaching forward from a hat's edge. */
const peak = (y, tilt, reach = 0.21) => {
  const slab = place(egg([0, 0, 0.12], [0.2, 0.016, reach]), [0, y, 0.12], [tilt, 0, 0])
  return (x, yy, z) => smax(slab(x, yy, z), -skull(x, yy, z), 0.01)
}

function accessoryLayers(p, face, xf) {
  const clay = (mat, c, color, lo, hi, tris, cell = 0.0085) => ({ mat, clay: c, xf, lo, hi, cell, tris, color: () => color })
  const main = hex(p.accent ?? '#ffffff')
  const out = []
  if (p.accessory === 'headphones') {
    const band = new Clay().add((x, y, z) => smax(Math.hypot(Math.hypot(x / 0.99, (y - 0.0) / 1.12) - 0.312, z * 0.75) - 0.02, -y, 0.01), 0.01, BONE.head)
    const cups = new Clay()
    for (const s of [-1, 1]) {
      band.add(place((x, y, z) => smax(Math.hypot(y, z) - 0.085, Math.abs(x) - 0.026, 0.03), [s * 0.327, -0.02, 0]), 0.012, BONE.head)
      cups.add(place((x, y, z) => smax(Math.hypot(y, z) - 0.09, Math.abs(x) - 0.022, 0.03), [s * 0.292, -0.02, 0]), 0.01, BONE.head)
    }
    out.push(clay('nylon', band, main, [-0.38, -0.13, -0.12], [0.38, 0.4, 0.12], 2200), clay('nylon', cups, hex('#3b3532'), [-0.34, -0.13, -0.12], [0.34, 0.1, 0.12], 900))
  } else if (p.accessory === 'glasses' || p.accessory === 'sunglasses') {
    const dark = p.accessory === 'sunglasses'
    const z = faceZ(face, EYE.x, EYE.y) + 0.026
    const frames = new Clay()
    for (const s of [-1, 1]) {
      const at = [s * 0.1, EYE.y, z]
      if (dark) {
        out.push(clay('gloss', new Clay().add(place(egg([0, 0, 0], [0.074, 0.06, 0.012]), at, [0, s * 0.22, 0]), 0.01, BONE.head), hex('#1c1a22'), [s * 0.1 - 0.1, -0.1, 0.17], [s * 0.1 + 0.1, 0.08, 0.32], 500, 0.007))
        frames.add(place((x, y, zz) => Math.hypot((Math.hypot(x / 0.077, y / 0.063) - 1) * 0.066, zz) - 0.0095, at, [0, s * 0.22, 0]), 0.004, BONE.head)
      } else frames.add(place((x, y, zz) => Math.hypot(Math.hypot(x, y) - 0.066, zz) - 0.0068, at, [0, s * 0.22, 0]), 0.004, BONE.head)
      frames.add(strand([[s * 0.168, 0.0, z - 0.018, 0.007], [s * 0.262, 0.0, 0.11, 0.007], [s * 0.288, -0.005, 0.0, 0.007]]), 0.006, BONE.head)
    }
    frames.add(strand([[-0.034, 0.0, z + 0.004, 0.0068], [0, 0.007, z + 0.008, 0.0068], [0.034, 0.0, z + 0.004, 0.0068]]), 0.006, BONE.head)
    out.push(clay(dark ? 'gloss' : 'metal', frames, main, [-0.32, -0.1, -0.03], [0.32, 0.09, 0.33], 2600, 0.0056))
  } else if (p.accessory === 'visor') {
    const c = new Clay()
      .add((x, y, z) => smax(Math.abs(skull(x, y, z) - 0.05) - 0.012, Math.abs(y - 0.165) - 0.034, 0.012), 0.01, BONE.head)
      .add(peak(0.165, -0.12, 0.165), 0.012, BONE.head)
    out.push(clay('nylon', c, main, [-0.36, 0.08, -0.34], [0.36, 0.3, 0.5], 4200, 0.007))
  } else if (p.accessory === 'cap') {
    const crown = (x, y, z) => smax(egg([0, 0.02, -0.01], [0.318, 0.325, 0.31])(x, y, z), 0.095 - y - Math.max(0, -z) * 0.12, 0.014)
    const c = new Clay().add(crown, 0.01, BONE.head)
    out.push(clay('cloth', c, main, [-0.36, 0.02, -0.36], [0.36, 0.4, 0.34], 1800))
    out.push(clay('cloth', new Clay().add(peak(0.115, 0.16), 0.01, BONE.head), dim(main, 0.2), [-0.26, 0.0, 0.1], [0.26, 0.2, 0.5], 900))
  }
  return out
}

/* ---- Body ---- */

/** The joints of the arms: hands wide apart, either side of the nameplate. */
export function frame(b) {
  const side = (s) => ({
    s,
    shoulder: [s * 0.215 * b, 0.93, -0.01],
    elbow: [s * (0.215 * b + 0.17), 0.6, 0.13],
    wrist: [s * 0.4, 0.5, 0.5],
  })
  return { A: side(1), B: side(-1) }
}

/** How far along an arm a point is: 0 at the shoulder, 1 at the elbow, 2 at the wrist; and how far off it. */
function armParam(J) {
  const seg = (a, b, x, y, z, end = 1) => {
    const d = b.map((v, i) => v - a[i])
    const t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), 0, end)
    return [t, Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t)]
  }
  return (x, y, z) => {
    const S = x > 0 ? J.A : J.B
    const u = seg(S.shoulder, S.elbow, x, y, z)
    const f = seg(S.elbow, S.wrist, x, y, z, 1.4)
    return u[1] < f[1] ? u : [1 + f[0], f[1]]
  }
}

/** Torso and sleeves, all soft curves. `puff` fattens them. */
export function torsoClay(b, { puff = 0, sleeve = 'long' } = {}) {
  const J = frame(b)
  const c = new Clay()
    .add(egg([0, 0.2, -0.02], [0.215 * b + puff, 0.2, 0.185 + puff]), 0.02, BONE.hips)
    .add(egg([0, 0.48, 0], [0.215 * b + puff, 0.3, 0.178 + puff]), 0.1, BONE.hips)
    .add(egg([0, 0.78, -0.005], [0.225 * b + puff, 0.27, 0.172 + puff]), 0.1, BONE.chest)
    .add(limb([-0.13 * b, 0.945, -0.012], [0.13 * b, 0.945, -0.012], 0.105 + puff), 0.08, BONE.chest)
  for (const [k, up, fo] of [['A', BONE.upperA, BONE.foreA], ['B', BONE.upperB, BONE.foreB]]) {
    const { shoulder, elbow, wrist } = J[k]
    if (sleeve === 'short') c.add(limb(shoulder, lerp3(shoulder, elbow, 0.6), 0.086 + puff, 0.086 + puff), 0.05, up)
    else {
      c.add(limb(shoulder, elbow, 0.092 + puff, 0.08 + puff), 0.05, up)
      c.add(limb(elbow, lerp3(elbow, wrist, 0.88), 0.08 + puff, 0.068 + puff * 0.7), 0.03, fo)
    }
  }
  return c
}

const collarRing = (y, R, r, front = 0) => (x, yy, z) => ring([0, y - front * smooth(-0.1, 0.16, z), -0.015], R, r, 1.05, 1)(x, yy, z)

function outfitLayers(p) {
  const b = p.build
  const J = frame(b)
  const arm = armParam(J)
  const main = hex(p.cloth)
  const trim = hex(p.trim)
  const out = []
  const cloth = (c, color, tris, o = {}) => out.push({ mat: 'cloth', clay: c, lo: [-0.6, -0.04, -0.32], hi: [0.6, 1.2, 0.66], cell: 0.011, tris, color, ...o })
  const nearArm = (x, y, z, r) => { const [t, off] = arm(x, y, z); return off < r ? t : -1 }

  if (p.outfit === 'hoodie') {
    const c = torsoClay(b, { puff: 0.012 })
      .add(collarRing(1.03, 0.15, 0.062, 0.05), 0.03, BONE.chest)
      .add(egg([0, 1.0, -0.17], [0.16, 0.13, 0.085]), 0.05, BONE.chest)
      .shape((d, x, y, z) => (z > 0 ? d - 0.014 * smooth(0.008, -0.008, Math.max(Math.abs(x) - 0.135 + 0.35 * Math.max(0, y - 0.42), Math.abs(y - 0.42) - 0.1)) : d))
    cloth(c, () => main, 5200)
    const cords = new Clay()
    for (const s of [-1, 1]) cords.add(strand([[s * 0.055, 0.985, 0.19, 0.01], [s * 0.062, 0.9, 0.197, 0.01], [s * 0.058, 0.79, 0.19, 0.01]]), 0.005, BONE.chest).add(ball([s * 0.058, 0.785, 0.19], 0.015), 0.006, BONE.chest)
    cloth(cords, () => trim, 500, { lo: [-0.1, 0.74, 0.1], hi: [0.1, 1.02, 0.25], cell: 0.007 })
  } else if (p.outfit === 'blazer') {
    const open = (y) => 0.105 * smooth(0.56, 1.0, y)
    const under = torsoClay(b, { puff: -0.006, sleeve: 'short' }).shape((d, x) => smax(d, Math.abs(x) - 0.15, 0.01))
      .add(collarRing(1.045, 0.112, 0.026, 0.035), 0.012, BONE.chest)
    cloth(under, () => trim, 2600, { lo: [-0.2, 0.45, -0.2], hi: [0.2, 1.12, 0.26], cell: 0.009 })
    const front = (y) => faceZ(under, 0, y)
    const tie = new Clay().add(egg([0, 0.99, front(0.99) + 0.004], [0.03, 0.026, 0.022]), 0.005, BONE.chest)
      .add(strand([[0, 0.96, front(0.96), 0.018], [0, 0.82, front(0.82) - 0.004, 0.028], [0, 0.66, front(0.66) - 0.006, 0.034]]), 0.008, BONE.chest)
    cloth(tie, () => hex(p.accent2), 600, { lo: [-0.08, 0.58, 0.08], hi: [0.08, 1.05, 0.27], cell: 0.0075 })
    const jacket = torsoClay(b, { puff: 0.014 }).shape((d, x, y, z) => {
      if (z < 0) return smax(d, y - 1.06, 0.02)
      return smax(smax(d, y > 0.56 ? open(y) - Math.abs(x) : -1, 0.01), y - 1.06, 0.02)
    })
    cloth(jacket, () => main, 6500, { cell: 0.0092 })
    const lapels = torsoClay(b, { puff: 0.026, sleeve: 'short' }).shape((d, x, y, z) => {
      const ax = Math.abs(x)
      const edge = Math.max(open(y) - ax, ax - open(y) - 0.066 * smooth(0.55, 0.72, y), 0.56 - y, y - 1.03, -z)
      return smax(d, edge, 0.008)
    })
    cloth(lapels, () => dim(main, 0.22), 2600, { lo: [-0.24, 0.5, 0], hi: [0.24, 1.08, 0.28], cell: 0.0075 })
    cloth(new Clay().add(ball([0.004, 0.52, faceZ(jacket, 0.004, 0.52)], 0.014), 0.01, BONE.hips), () => trim, 80, { lo: [-0.03, 0.49, 0.1], hi: [0.03, 0.55, 0.26], cell: 0.007 })
    const cuffs = new Clay()
    for (const [k, bone] of [['A', BONE.foreA], ['B', BONE.foreB]]) cuffs.add(limb(lerp3(J[k].elbow, J[k].wrist, 0.8), lerp3(J[k].elbow, J[k].wrist, 1.2), 0.0735), 0.005, bone)
    cuffs.shape((d, x, y, z) => smax(d, (arm(x, y, z)[0] - 2.07) * 0.42, 0.008))
    cloth(cuffs, () => trim, 1500, { lo: [-0.5, 0.4, 0.3], hi: [0.5, 0.62, 0.6], cell: 0.0062 })
  } else if (p.outfit === 'sweater') {
    const c = torsoClay(b, { puff: 0.014 })
      .add(collarRing(1.05, 0.118, 0.044, 0.02), 0.012, BONE.chest)
    cloth(c, () => main, 5000)
    // The stripes are their own layer, just proud of the wool, so their edges are clean.
    const band = (x, y, z) => { const t = nearArm(x, y, z, 0.13); return Math.abs(t >= 0 && Math.abs(x) > 0.2 * b ? (t - 0.42) / 0.3 : (0.79 - y) / 0.1) }
    const stripes = torsoClay(b, { puff: 0.018 }).shape((d, x, y, z) => {
      const v = band(x, y, z)
      return smax(d, Math.min(v - 0.55, Math.abs(v - 0.98) - 0.13) * 0.1, 0.004)
    })
    cloth(stripes, () => trim, 6000, { lo: [-0.5, 0.5, -0.26], hi: [0.5, 1.02, 0.3], cell: 0.0075 })
  } else if (p.outfit === 'puffer') {
    // Fat rolls: across the body, and round the sleeves.
    const c = torsoClay(b, { puff: 0.022 })
      .add(collarRing(1.04, 0.128, 0.05), 0.02, BONE.chest)
      .add(collarRing(1.1, 0.12, 0.042), 0.01, BONE.chest)
      .shape((d, x, y, z) => {
        if (d > 0.06 || y > 1.0) return d
        const t = nearArm(x, y, z, 0.17)
        const u = t >= 0 && Math.abs(x) > 0.2 ? t * 3.2 + 0.3 : y / 0.125
        return d - 0.026 * Math.sqrt(Math.abs(Math.sin(u * Math.PI))) + 0.008
      })
    cloth(c, (x, y, z) => (z > 0 && Math.abs(x) < 0.011 && y < 1.14 ? trim : main), 7500, { mat: 'nylon', cell: 0.0105 })
  } else {
    const c = torsoClay(b, { puff: 0.006, sleeve: 'short' })
      .shape((d, x, y, z) => (z > 0 && y > 0.76 && y < 1.0 ? d - 0.006 * smooth(0.032, 0.024, Math.abs(x)) : d))
    cloth(c, () => main, 4200)
    const edging = torsoClay(b, { puff: 0.011, sleeve: 'short' }).shape((d, x, y, z) => smax(d, Math.max(0.52 - nearArm(x, y, z, 0.14), 0.2 - Math.abs(x)) * 0.35, 0.004))
    cloth(edging, () => trim, 1200, { lo: [-0.5, 0.55, -0.2], hi: [0.5, 1, 0.25], cell: 0.0075 })
    const collar = new Clay().add(collarRing(1.035, 0.118, 0.034, 0.035), 0.01, BONE.chest)
    for (const s of [-1, 1]) {
      collar.add(limb([s * 0.045, 0.99, faceZ(c, s * 0.045, 0.99)], [s * 0.085, 0.93, faceZ(c, s * 0.085, 0.93)], 0.028, 0.015), 0.025, BONE.chest)
    }
    cloth(collar, () => trim, 1200, { lo: [-0.2, 0.88, -0.2], hi: [0.2, 1.12, 0.24], cell: 0.0085 })
    const buttons = new Clay()
    for (const y of [0.93, 0.86]) buttons.add(ball([0, y, faceZ(c, 0, y)], 0.0095), 0.004, BONE.chest)
    cloth(buttons, () => trim, 120, { lo: [-0.03, 0.83, 0.1], hi: [0.03, 0.96, 0.24], cell: 0.006 })
    const bare = new Clay()
    for (const [k, up, fo] of [['A', BONE.upperA, BONE.foreA], ['B', BONE.upperB, BONE.foreB]]) {
      const { shoulder, elbow, wrist } = J[k]
      bare.add(limb(lerp3(shoulder, elbow, 0.4), elbow, 0.064, 0.06), 0.02, up).add(limb(elbow, lerp3(elbow, wrist, 0.94), 0.06, 0.045), 0.03, fo)
    }
    out.push({ mat: 'skin', clay: bare, lo: [-0.5, 0.4, -0.1], hi: [0.5, 0.9, 0.6], cell: 0.011, tris: 1500, color: () => hex(p.skin) })
  }
  return out
}

/** Chunky hands, lying flat: three fingers and a thumb. */
export function handLayers(p) {
  const J = frame(p.build)
  return [['A', BONE.handA], ['B', BONE.handB]].map(([k, bone]) => {
    const { s, wrist } = J[k]
    const hand = new Clay().add(egg([0, -0.036, 0.055], [0.058, 0.04, 0.07]), 0.01)
    for (const i of [-1, 0, 1]) hand.add(strand([[i * 0.035, -0.036, 0.09, 0.026], [i * 0.04, -0.04, 0.135, 0.026], [i * 0.041, -0.054, 0.165 - Math.abs(i) * 0.012, 0.024]]), 0.012)
    hand.add(strand([[-s * 0.045, -0.04, 0.04, 0.026], [-s * 0.082, -0.05, 0.085, 0.024]]), 0.025)
    hand.add(limb([0, -0.012, -0.045], [0, -0.025, 0.03], 0.046), 0.03)
    const c = new Clay().add(place(hand.dist, wrist, [0, -s * 0.18, 0]), 0.01, bone)
    return { mat: 'skin', clay: c, lo: [wrist[0] - 0.16, 0.38, 0.42], hi: [wrist[0] + 0.16, 0.6, 0.74], cell: 0.0078, tris: 1000, color: () => hex(p.skin) }
  })
}

export function legLayers(p) {
  const legs = new Clay().add(egg([0, 0.11, 0], [0.22, 0.12, 0.2]), 0.03)
  const shoes = new Clay()
  for (const s of [-1, 1]) {
    legs.add(limb([s * 0.105, 0.1, 0.02], [s * 0.13, 0.075, 0.38], 0.115, 0.1), 0.05)
    legs.add(limb([s * 0.13, 0.075, 0.38], [s * 0.125, -0.6, 0.31], 0.1, 0.082), 0.04)
    shoes.add(egg([s * 0.13, -0.71, 0.39], [0.082, 0.075, 0.155]), 0.01).add(limb([s * 0.125, -0.62, 0.31], [s * 0.125, -0.69, 0.32], 0.07), 0.05)
  }
  shoes.cut((x, y) => y + 0.765, 0.012)
  return [
    { mat: 'cloth', clay: legs, lo: [-0.3, -0.7, -0.24], hi: [0.3, 0.26, 0.54], cell: 0.014, tris: 1500, color: () => hex(p.pants) },
    { mat: 'cloth', clay: shoes, lo: [-0.26, -0.8, 0.2], hi: [0.26, -0.52, 0.58], cell: 0.0105, tris: 1300, color: (x, y) => (y < -0.728 ? hex('#f7f3ea') : hex(p.shoes)) },
  ]
}

export function buildPlayer(p) {
  const xf = HEAD_AT
  const face = headClay()
  const skin = hex(p.skin)
  const blush = hex(p.blush)
  const layers = [
    {
      mat: 'skin', clay: face, xf, lo: [-0.34, -0.55, -0.3], hi: [0.34, 0.32, 0.33], cell: 0.0088, tris: 6500, shade: [0.84, 0.74, 0.72],
      color: (x, y, z) => blend(skin, blush, z > 0 ? 0.5 * smooth(0.062, 0.012, Math.hypot(Math.abs(x) - 0.158, y + 0.078)) : 0),
    },
    {
      mat: 'hair', clay: hairClay(p.hair), xf, lo: [-0.38, -0.54, -0.36], hi: [0.38, 0.5, 0.36], cell: 0.0098,
      tris: { curls: 7000, long: 5200 }[p.hair] ?? 5200, color: () => hex(p.hairColor),
    },
    ...faceLayers(p, face, xf),
    ...accessoryLayers(p, face, xf),
    ...outfitLayers(p),
    ...handLayers(p),
    ...legLayers(p),
  ]
  if (p.beard) layers.push({ mat: 'hair', clay: beardClay(), xf, lo: [-0.32, -0.33, -0.08], hi: [0.32, 0.09, 0.32], cell: 0.0088, tris: 2200, color: () => hex(p.hairColor) })

  // Where the joints are, for the page to move them.
  const P = placer(xf.pos, xf.rot, xf.s)
  const J = frame(p.build)
  const eye = (s) => P.fwd([s * EYE.x, EYE.y, faceZ(face, s * EYE.x, EYE.y)])
  return {
    layers,
    joints: {
      chest: [0, 0.5, 0], neck: P.fwd([0, -0.3, -0.02]), head: P.fwd([0, -0.2, 0]), skull: P.fwd([0, 0, 0]),
      eyeA: eye(1), eyeB: eye(-1), mouth: P.fwd([0, -0.12, faceZ(face, 0, -0.12)]),
      shoulderA: J.A.shoulder, elbowA: J.A.elbow, wristA: J.A.wrist,
      shoulderB: J.B.shoulder, elbowB: J.B.elbow, wristB: J.B.wrist,
    },
  }
}

/** The cast, in table order: About, Experience, Projects, Skills, Education. */
export const CAST = [
  {
    name: 'hoodie', skin: '#f0bd95', blush: '#ea8a72', mouth: '#8d4335', hair: 'crop', hairColor: '#4a2d1d', build: 1,
    outfit: 'hoodie', cloth: '#3f9d7c', trim: '#f6efdf', pants: '#46526a', shoes: '#e9a63f', accessory: 'headphones', accent: '#f0693e',
  },
  {
    name: 'blazer', skin: '#d9a072', blush: '#cf6e50', mouth: '#70352a', hair: 'swept', hairColor: '#2a1d1a', build: 1, smile: 0.04, browWeight: 1.15,
    outfit: 'blazer', cloth: '#35508c', trim: '#f8f4ea', accent2: '#c93a46', pants: '#2b3753', shoes: '#6e4128', accessory: 'glasses', accent: '#d6a548',
  },
  {
    name: 'sweater', skin: '#9c653f', blush: '#b55138', mouth: '#4c2018', hair: 'curls', hairColor: '#2b1c17', build: 1.12, beard: true, browWeight: 1.15,
    outfit: 'sweater', cloth: '#d0453f', trim: '#f8ecd2', pants: '#4c423c', shoes: '#d8b384', accessory: 'visor', accent: '#2fa56f',
  },
  {
    name: 'puffer', skin: '#f6cba9', blush: '#ee8b80', mouth: '#a83a42', hair: 'bun', hairColor: '#a0492a', build: 0.92,
    outfit: 'puffer', cloth: '#8462c4', trim: '#f4b459', pants: '#34323f', shoes: '#f2ede2', accessory: 'sunglasses', accent: '#f4b459',
  },
  {
    name: 'polo', skin: '#e6ae84', blush: '#de7763', mouth: '#93403a', hair: 'long', hairColor: '#7a4526', build: 0.92, smile: 0.05,
    outfit: 'polo', cloth: '#efb642', trim: '#fdf6e6', pants: '#3f658c', shoes: '#f2ede2', accessory: 'cap', accent: '#2f5fa3',
  },
]
