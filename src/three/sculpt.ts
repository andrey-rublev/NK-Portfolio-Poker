import * as THREE from 'three'

/**
 * Reads the sculpted models (made by scripts/sculpt; see pack.mjs for the
 * format). Every vertex has a colour, with its shading baked in, and up to two
 * joints that carry it.
 */

export type Vec3 = [number, number, number]

export interface SculptMesh {
  mat: string
  position: Float32Array
  normal: Float32Array
  /** Linear, 0..1. */
  color: Float32Array
  /** Two joints and the second one's share, per vertex. */
  jointA: Uint8Array
  jointB: Uint8Array
  share: Float32Array
  index: Uint32Array
}

export interface Sculpt {
  joints: Record<string, Vec3>
  meshes: SculptMesh[]
}

interface Header {
  joints?: Record<string, Vec3>
  meshes: { mat: string; vertices: number; indices: number; lo: Vec3; hi: Vec3 }[]
}

const toLinear = Float32Array.from({ length: 256 }, (_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r)

function unpack(buffer: ArrayBuffer): Sculpt {
  const size = new DataView(buffer).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as Header
  const bytes = new Uint8Array(buffer, 4 + size)
  let at = 0
  /** One column of whole numbers, stored as differences split into byte planes. */
  const column = (n: number, planes: number) => {
    const out = new Int32Array(n)
    let v = 0
    for (let i = 0; i < n; i += 1) {
      let z = 0
      for (let b = 0; b < planes; b += 1) z |= bytes[at + b * n + i] << (8 * b)
      v += (z >>> 1) ^ -(z & 1)
      out[i] = v
    }
    at += n * planes
    return out
  }

  const meshes = head.meshes.map(({ mat, vertices: n, indices, lo, hi }): SculptMesh => {
    const position = new Float32Array(n * 3)
    for (let k = 0; k < 3; k += 1) {
      const q = column(n, 3)
      const s = (hi[k] - lo[k]) / 65535
      for (let i = 0; i < n; i += 1) position[i * 3 + k] = lo[k] + q[i] * s
    }
    const normal = new Float32Array(n * 3)
    const u = column(n, 2)
    const v = column(n, 2)
    for (let i = 0; i < n; i += 1) {
      let x = (u[i] / 255) * 2 - 1
      let y = (v[i] / 255) * 2 - 1
      const z = 1 - Math.abs(x) - Math.abs(y)
      const t = Math.max(-z, 0)
      x += x >= 0 ? -t : t
      y += y >= 0 ? -t : t
      const l = Math.hypot(x, y, z) || 1
      normal[i * 3] = x / l
      normal[i * 3 + 1] = y / l
      normal[i * 3 + 2] = z / l
    }
    const color = new Float32Array(n * 3)
    for (let k = 0; k < 3; k += 1) {
      const q = column(n, 2)
      for (let i = 0; i < n; i += 1) color[i * 3 + k] = toLinear[q[i]]
    }
    const jointA = Uint8Array.from(column(n, 1))
    const jointB = Uint8Array.from(column(n, 1))
    const share = Float32Array.from(column(n, 2), (q) => q / 255)
    const index = Uint32Array.from(column(indices, 3))
    return { mat, position, normal, color, jointA, jointB, share, index }
  })
  return { joints: head.joints ?? {}, meshes }
}

export async function loadSculpt(url: string): Promise<Sculpt> {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`Could not load ${url}: ${res.status}`)
  return unpack(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
