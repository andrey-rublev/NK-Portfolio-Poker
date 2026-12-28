/**
 * The file format the page reads (see src/three/sculpt.ts): a JSON header,
 * then each mesh's numbers, rounded off, stored as differences and gzipped.
 */
import { gzipSync } from 'node:zlib'

const zigzag = (d) => (d << 1) ^ (d >> 31)

/** Differences between neighbours in a column, split into its low and high bytes. */
function column(out, n, get, bytes) {
  const planes = Array.from({ length: bytes }, () => new Uint8Array(n))
  let prev = 0
  for (let i = 0; i < n; i += 1) {
    const v = get(i)
    const z = zigzag(v - prev) >>> 0
    prev = v
    for (let b = 0; b < bytes; b += 1) planes[b][i] = (z >>> (8 * b)) & 255
  }
  out.push(...planes)
}

function octahedral(x, y, z) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1
  let u = x / s
  let v = y / s
  if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)]
  return [Math.round((u * 0.5 + 0.5) * 255), Math.round((v * 0.5 + 0.5) * 255)]
}

export function pack(meshes, meta = {}) {
  const head = { ...meta, meshes: [] }
  const out = []
  for (const m of meshes) {
    const n = m.pos.length / 3
    const lo = [Infinity, Infinity, Infinity]
    const hi = [-Infinity, -Infinity, -Infinity]
    m.pos.forEach((v, i) => {
      lo[i % 3] = Math.min(lo[i % 3], v)
      hi[i % 3] = Math.max(hi[i % 3], v)
    })
    head.meshes.push({ mat: m.mat, vertices: n, indices: m.idx.length, lo, hi })
    for (let k = 0; k < 3; k += 1) column(out, n, (i) => Math.round(((m.pos[i * 3 + k] - lo[k]) / (hi[k] - lo[k] || 1)) * 65535), 2 + 1)
    const oct = Array.from({ length: n }, (_, i) => octahedral(m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2]))
    for (let k = 0; k < 2; k += 1) column(out, n, (i) => oct[i][k], 2)
    for (let k = 0; k < 3; k += 1) column(out, n, (i) => Math.round(m.col[i * 3 + k] * 255), 2)
    for (let k = 0; k < 2; k += 1) column(out, n, (i) => m.skin[i * 3 + k], 1)
    column(out, n, (i) => Math.round(m.skin[i * 3 + 2] * 255), 2)
    column(out, m.idx.length, (i) => m.idx[i], 3)
  }
  const json = Buffer.from(JSON.stringify(head, (k, v) => (typeof v === 'number' ? +v.toFixed(6) : v)))
  const size = Buffer.alloc(4)
  size.writeUInt32LE(json.length)
  return gzipSync(Buffer.concat([size, json, ...out]), { level: 9 })
}
