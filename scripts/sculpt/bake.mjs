/** Turn a figure's layers into finished meshes: shaded by their surroundings, thinned, one per material. */
import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, gradient, mesh, placer, thin } from './sdf.mjs'

/** How open the sky is above a point: 1 in the open, less in creases and under things. */
function openness(world, p, n) {
  let shut = 0
  let w = 1
  for (const h of [0.012, 0.03, 0.065, 0.13]) {
    const d = world(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h)
    shut += (w * clamp(h - d, 0, h)) / h
    w *= 0.62
  }
  return clamp(1 - shut * 0.52, 0, 1)
}

/** `extra` shapes cast shade without being part of the mesh. */
export function bake(layers, { extra = [], detail = 1 } = {}) {
  const solid = layers.filter((l) => l.clay)
  const fields = solid.map((l) => {
    const pad = 0.14
    if (!l.xf) return { f: l.clay.dist, lo: l.lo.map((v) => v - pad), hi: l.hi.map((v) => v + pad) }
    const P = placer(l.xf.pos, l.xf.rot, l.xf.s)
    return {
      f: (x, y, z) => { const q = P.inv(x, y, z); return l.clay.dist(q[0], q[1], q[2]) * l.xf.s },
      local: P, lo: l.lo.map((v) => v - pad), hi: l.hi.map((v) => v + pad),
    }
  })
  const world = (x, y, z) => {
    let d = 1
    for (const F of fields) {
      const q = F.local ? F.local.inv(x, y, z) : [x, y, z]
      if (q[0] < F.lo[0] || q[1] < F.lo[1] || q[2] < F.lo[2] || q[0] > F.hi[0] || q[1] > F.hi[1] || q[2] > F.hi[2]) continue
      d = Math.min(d, F.f(x, y, z))
    }
    for (const f of extra) d = Math.min(d, f(x, y, z))
    return d
  }

  const out = []
  for (const l of layers) {
    const P = l.xf ? placer(l.xf.pos, l.xf.rot, l.xf.s) : null
    let m
    if (l.clay) {
      const raw = mesh(l.clay.dist, l.lo, l.hi, l.cell)
      const n = raw.pos.length / 3
      m = { ...raw, nor: new Float32Array(n * 3), col: new Float32Array(n * 3), skin: new Float32Array(n * 3) }
      for (let i = 0; i < n; i += 1) {
        const p = raw.pos.subarray(i * 3, i * 3 + 3)
        const g = gradient(l.clay.dist, p[0], p[1], p[2], l.cell * 0.3)
        m.nor.set(g, i * 3)
        m.skin.set(l.clay.weights(p[0], p[1], p[2]), i * 3)
        m.col.set(l.color(p[0], p[1], p[2], g), i * 3)
      }
      m = thin(m, Math.round(l.tris * detail))
    } else {
      let g = l.geom.clone()
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
      if (l.colors) g.setAttribute('color', new THREE.BufferAttribute(l.colors, 3))
      if (!g.index) g = mergeVertices(g, 1e-5)
      if (!g.getAttribute('normal')) g.computeVertexNormals()
      g.translate(...(l.at ?? [0, 0, 0]))
      const n = g.getAttribute('position').count
      const col = l.colors ? Float32Array.from(g.getAttribute('color').array) : new Float32Array(n * 3)
      if (!l.colors) for (let i = 0; i < n; i += 1) col.set(l.color, i * 3)
      const skin = new Float32Array(n * 3)
      for (let i = 0; i < n; i += 1) skin.set([l.bone, l.bone, 0], i * 3)
      m = { pos: Float32Array.from(g.getAttribute('position').array), nor: Float32Array.from(g.getAttribute('normal').array), col, skin, idx: Uint32Array.from(g.index.array) }
    }
    const n = m.pos.length / 3
    for (let i = 0; i < n; i += 1) {
      if (P) {
        m.pos.set(P.fwd(m.pos.subarray(i * 3, i * 3 + 3)), i * 3)
        const o = P.fwd([0, 0, 0])
        const q = P.fwd(m.nor.subarray(i * 3, i * 3 + 3))
        m.nor.set(q.map((v, k) => (v - o[k]) / l.xf.s), i * 3)
      }
      const open = l.mat === 'eye' ? 0.94 : (l.mat === 'gloss' ? 0.5 : 0) + (l.mat === 'gloss' ? 0.5 : 1) * openness(world, m.pos.subarray(i * 3, i * 3 + 3), m.nor.subarray(i * 3, i * 3 + 3))
      // Skin's shade stays warm; cloth's goes darker.
      const s = l.shade ?? (l.mat === 'skin' ? [0.52, 0.34, 0.3] : [0.3, 0.28, 0.3])
      for (let k = 0; k < 3; k += 1) m.col[i * 3 + k] = clamp(m.col[i * 3 + k] * (s[k] + (1 - s[k]) * open), 0, 1)
    }
    out.push({ mat: l.mat, ...m })
  }

  // One mesh per material.
  const mats = {}
  for (const m of out) (mats[m.mat] ??= []).push(m)
  return Object.entries(mats).map(([mat, list]) => {
    const n = list.reduce((a, m) => a + m.pos.length / 3, 0)
    const t = list.reduce((a, m) => a + m.idx.length, 0)
    const r = { mat, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), col: new Float32Array(n * 3), skin: new Float32Array(n * 3), idx: new Uint32Array(t) }
    let v = 0
    let i = 0
    for (const m of list) {
      for (const k of ['pos', 'nor', 'col', 'skin']) r[k].set(m[k], v * 3)
      for (let q = 0; q < m.idx.length; q += 1) r.idx[i + q] = m.idx[q] + v
      v += m.pos.length / 3
      i += m.idx.length
    }
    return r
  })
}
