/**
 * A small sculpting kit: shapes are signed distance functions, blended together
 * like clay, then turned into meshes ("surface nets") and thinned out.
 */
import { MeshoptSimplifier } from 'meshoptimizer/simplifier'

await MeshoptSimplifier.ready

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const mix = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
export const smax = (a, b, k) => -smin(-a, -b, k)

/* ---- Shapes: each returns (x, y, z) => distance ---- */

export const ball = ([cx, cy, cz], r) => (x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r

export const egg = ([cx, cy, cz], [rx, ry, rz]) => (x, y, z) => {
  const px = x - cx
  const py = y - cy
  const pz = z - cz
  const k0 = Math.hypot(px / rx, py / ry, pz / rz)
  const k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz))
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1
}

/** A limb from a to b, its radius running from ra to rb. */
export const limb = (a, b, ra, rb = ra) => {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const dz = b[2] - a[2]
  const len2 = dx * dx + dy * dy + dz * dz || 1e-9
  return (x, y, z) => {
    const px = x - a[0]
    const py = y - a[1]
    const pz = z - a[2]
    const t = clamp((px * dx + py * dy + pz * dz) / len2, 0, 1)
    return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - mix(ra, rb, t)
  }
}

/** A limb through several points: [x, y, z, r] each. */
export const strand = (pts) => {
  const segs = pts.slice(1).map((p, i) => limb(pts[i], p, pts[i][3], p[3]))
  return (x, y, z) => {
    let d = Infinity
    for (const s of segs) d = Math.min(d, s(x, y, z))
    return d
  }
}

export const block = ([cx, cy, cz], [hx, hy, hz], r) => (x, y, z) => {
  const qx = Math.abs(x - cx) - hx + r
  const qy = Math.abs(y - cy) - hy + r
  const qz = Math.abs(z - cz) - hz + r
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r
}

/** A ring lying flat (its axis is y), `sx`/`sz` stretching it into an oval. */
export const ring = ([cx, cy, cz], R, r, sx = 1, sz = 1) => (x, y, z) =>
  Math.hypot(Math.hypot((x - cx) / sx, (z - cz) / sz) - R, y - cy) - r

/** Place a shape: rotated (radians, x then y then z), scaled, then moved. */
export const place = (f, pos, rot = [0, 0, 0], s = 1) => {
  const inv = placer(pos, rot, s).inv
  return (x, y, z) => {
    const p = inv(x, y, z)
    return f(p[0], p[1], p[2]) * s
  }
}

/** The same placement as point maps: `fwd` out of the local frame, `inv` into it. */
export function placer(pos, rot, s) {
  const [cx, cy, cz] = rot.map(Math.cos)
  const [sx, sy, sz] = rot.map(Math.sin)
  // R = Rz * Ry * Rx
  const m = [
    cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
    sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
    -sy, cy * sx, cy * cx,
  ]
  return {
    fwd: ([x, y, z]) => [
      pos[0] + s * (m[0] * x + m[1] * y + m[2] * z),
      pos[1] + s * (m[3] * x + m[4] * y + m[5] * z),
      pos[2] + s * (m[6] * x + m[7] * y + m[8] * z),
    ],
    inv: (x, y, z) => {
      const a = (x - pos[0]) / s
      const b = (y - pos[1]) / s
      const c = (z - pos[2]) / s
      return [m[0] * a + m[3] * b + m[6] * c, m[1] * a + m[4] * b + m[7] * c, m[2] * a + m[5] * b + m[8] * c]
    },
  }
}

/* ---- A lump of clay: shapes added and cut in order ---- */

export class Clay {
  constructor() {
    this.steps = []
    this.after = []
  }
  /** Blend a shape on. `bone` is the joint that carries it. */
  add(f, k = 0.02, bone = 0) {
    this.steps.push({ f, k, bone, cut: false })
    return this
  }
  /** Carve a shape away. */
  cut(f, k = 0.01) {
    this.steps.push({ f, k, cut: true })
    return this
  }
  /** Adjust the finished surface: (distance, x, y, z) => distance. */
  shape(f) {
    this.after.push(f)
    return this
  }
  dist = (x, y, z) => {
    let d = 1e3
    for (const s of this.steps) d = s.cut ? smax(d, -s.f(x, y, z), s.k) : smin(d, s.f(x, y, z), s.k)
    for (const f of this.after) d = f(d, x, y, z)
    return d
  }
  /** The two joints that carry a point, and the second one's share. */
  weights(x, y, z, soft = 0.022) {
    let min = Infinity
    const ds = this.steps.map((s) => {
      if (s.cut) return null
      const d = s.f(x, y, z)
      min = Math.min(min, d)
      return d
    })
    const by = new Map()
    this.steps.forEach((s, i) => {
      if (s.cut) return
      const w = Math.exp(-(ds[i] - min) / soft)
      by.set(s.bone, Math.max(by.get(s.bone) ?? 0, w))
    })
    const top = [...by].sort((a, b) => b[1] - a[1])
    if (top.length < 2) return [top[0][0], top[0][0], 0]
    const share = top[1][1] / (top[0][1] + top[1][1])
    return share < 0.02 ? [top[0][0], top[0][0], 0] : [top[0][0], top[1][0], share]
  }
}

export const gradient = (f, x, y, z, e = 0.0015) => {
  const gx = f(x + e, y, z) - f(x - e, y, z)
  const gy = f(x, y + e, z) - f(x, y - e, z)
  const gz = f(x, y, z + e) - f(x, y, z - e)
  const l = Math.hypot(gx, gy, gz) || 1
  return [gx / l, gy / l, gz / l]
}

/** Mesh a distance function inside a box, one vertex per surface cell. */
export function mesh(f, lo, hi, cell) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1)
  const [nx, ny, nz] = n
  const grid = new Float32Array(nx * ny * nz)
  for (let k = 0, i = 0; k < nz; k += 1)
    for (let j = 0; j < ny; j += 1)
      for (let h = 0; h < nx; ) {
        // Far from the surface, one reading covers the next few cells too.
        const d = f(lo[0] + h * cell, lo[1] + j * cell, lo[2] + k * cell)
        const run = Math.min(nx - h, Math.max(1, Math.floor((Math.abs(d) * 0.45) / cell)))
        for (let q = 0; q < run; q += 1) grid[i + q] = d
        h += run
        i += run
      }

  const at = (a, b, c) => a + nx * (b + ny * c)
  const id = new Int32Array(grid.length).fill(-1)
  const pos = []
  for (let k = 0; k < nz - 1; k += 1)
    for (let j = 0; j < ny - 1; j += 1)
      for (let h = 0; h < nx - 1; h += 1) {
        let sx = 0
        let sy = 0
        let sz = 0
        let c = 0
        const v = (q) => grid[at(h + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]
        for (let q = 0; q < 8; q += 1)
          for (const bit of [1, 2, 4]) {
            if (q & bit) continue
            const a = v(q)
            const b = v(q | bit)
            if (a < 0 === b < 0) continue
            const t = a / (a - b)
            sx += (q & 1) + (bit === 1 ? t : 0)
            sy += ((q >> 1) & 1) + (bit === 2 ? t : 0)
            sz += (q >> 2) + (bit === 4 ? t : 0)
            c += 1
          }
        if (!c) continue
        id[at(h, j, k)] = pos.length / 3
        pos.push(lo[0] + (h + sx / c) * cell, lo[1] + (j + sy / c) * cell, lo[2] + (k + sz / c) * cell)
      }

  const idx = []
  const quad = (a, b, c, d, flip) => (flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d))
  for (let k = 1; k < nz - 1; k += 1)
    for (let j = 1; j < ny - 1; j += 1)
      for (let h = 1; h < nx - 1; h += 1) {
        const a = grid[at(h, j, k)] < 0
        if (a !== grid[at(h + 1, j, k)] < 0) quad(id[at(h, j - 1, k - 1)], id[at(h, j, k - 1)], id[at(h, j, k)], id[at(h, j - 1, k)], !a)
        if (a !== grid[at(h, j + 1, k)] < 0) quad(id[at(h - 1, j, k - 1)], id[at(h - 1, j, k)], id[at(h, j, k)], id[at(h, j, k - 1)], !a)
        if (a !== grid[at(h, j, k + 1)] < 0) quad(id[at(h - 1, j - 1, k)], id[at(h, j - 1, k)], id[at(h, j, k)], id[at(h - 1, j, k)], !a)
      }

  // Pull each vertex onto the true surface.
  for (let i = 0; i < pos.length; i += 3) {
    for (let r = 0; r < 2; r += 1) {
      const d = clamp(f(pos[i], pos[i + 1], pos[i + 2]), -cell * 0.4, cell * 0.4)
      const g = gradient(f, pos[i], pos[i + 1], pos[i + 2])
      for (let a = 0; a < 3; a += 1) pos[i + a] -= g[a] * d
    }
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) }
}

/** Thin a mesh to about `tris` triangles, keeping creases and colour edges. */
export function thin(m, tris, error = 0.02) {
  const n = m.pos.length / 3
  const attr = new Float32Array(n * 6)
  for (let i = 0; i < n; i += 1) {
    attr.set(m.nor.subarray(i * 3, i * 3 + 3), i * 6)
    attr.set(m.col.subarray(i * 3, i * 3 + 3), i * 6 + 3)
  }
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(
    m.idx, m.pos, 3, attr, 6, [0.25, 0.25, 0.25, 1, 1, 1], null, Math.min(m.idx.length, tris * 3), error, [],
  )
  // Keep only the vertices still used, in the order they are first drawn.
  const remap = new Int32Array(n).fill(-1)
  const order = []
  const out = new Uint32Array(idx.length)
  idx.forEach((v, i) => {
    if (remap[v] < 0) {
      remap[v] = order.length
      order.push(v)
    }
    out[i] = remap[v]
  })
  const take = (src, w) => {
    const a = new src.constructor(order.length * w)
    order.forEach((v, i) => a.set(src.subarray(v * w, v * w + w), i * w))
    return a
  }
  return { idx: out, pos: take(m.pos, 3), nor: take(m.nor, 3), col: take(m.col, 3), skin: take(m.skin, 3) }
}
