import { useLayoutEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RAIL, TABLE } from './layout'
import { feltTexture, leatherTextures, walnutTexture } from './textures'

/** A closed 3D curve tracing the table's ellipse in the XZ plane. */
class EllipseCurve3D extends THREE.Curve<THREE.Vector3> {
  radiusX: number
  radiusZ: number
  y: number

  constructor(radiusX: number, radiusZ: number, y: number) {
    super()
    this.radiusX = radiusX
    this.radiusZ = radiusZ
    this.y = y
  }

  getPoint(t: number, target = new THREE.Vector3()) {
    const a = t * Math.PI * 2
    return target.set(
      this.radiusX * Math.cos(a),
      this.y,
      this.radiusZ * Math.sin(a),
    )
  }
}

/** Points (+ outward normals) of a rounded-rectangle cross-section profile. */
function roundedRectProfile(halfW: number, halfH: number, r: number, cs: number) {
  const pts: { u: number; v: number; nu: number; nv: number }[] = []
  const corner = (cu: number, cv: number, a0: number, a1: number) => {
    for (let k = 0; k <= cs; k += 1) {
      const a = a0 + (a1 - a0) * (k / cs)
      const nu = Math.cos(a)
      const nv = Math.sin(a)
      pts.push({ u: cu + r * nu, v: cv + r * nv, nu, nv })
    }
  }
  corner(halfW - r, -(halfH - r), -Math.PI / 2, 0) // bottom-right
  corner(halfW - r, halfH - r, 0, Math.PI / 2) // top-right
  corner(-(halfW - r), halfH - r, Math.PI / 2, Math.PI) // top-left
  corner(-(halfW - r), -(halfH - r), Math.PI, Math.PI * 1.5) // bottom-left
  return pts
}

/**
 * Sweep a rounded-rectangle profile around the table ellipse so the rail's
 * cross-section is a rounded rectangle (flat-ish top and sides), not an oval.
 * The profile stays upright (its horizontal axis is the radial, vertical is +Y).
 */
function makeRoundedRailGeometry(
  rx: number,
  rz: number,
  yc: number,
  halfW: number,
  halfH: number,
  r: number,
  segs: number,
  cs: number,
): THREE.BufferGeometry {
  const profile = roundedRectProfile(halfW, halfH, r, cs)
  const P = profile.length
  // v runs along the profile by arc length (not by point index), so a texture
  // row maps to a fixed place on the cross-section -- the leather's stitching
  // lines up along the top of the rail.
  const vs: number[] = [0]
  for (let j = 1; j < P; j += 1) {
    const a = profile[j - 1]
    const b = profile[j]
    vs.push(vs[j - 1] + Math.hypot(b.u - a.u, b.v - a.v))
  }
  const perimeter = vs[P - 1] + Math.hypot(profile[0].u - profile[P - 1].u, profile[0].v - profile[P - 1].v)
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  for (let i = 0; i < segs; i += 1) {
    const t = i / segs
    const ang = t * Math.PI * 2
    const cxp = rx * Math.cos(ang)
    const czp = rz * Math.sin(ang)
    const tx = -rx * Math.sin(ang)
    const tz = rz * Math.cos(ang)
    const tl = Math.hypot(tx, tz) || 1
    // Outward horizontal normal (tangent rotated +90° in the XZ plane).
    const nx = tz / tl
    const nz = -tx / tl
    for (let j = 0; j < P; j += 1) {
      const { u, v, nu, nv } = profile[j]
      positions.push(cxp + nx * u, yc + v, czp + nz * u)
      normals.push(nx * nu, nv, nz * nu)
      uvs.push(t * 8, vs[j] / perimeter)
    }
  }
  const indices: number[] = []
  for (let i = 0; i < segs; i += 1) {
    const i2 = (i + 1) % segs
    for (let j = 0; j < P; j += 1) {
      const j2 = (j + 1) % P
      const a = i * P + j
      const b = i2 * P + j
      const cc = i2 * P + j2
      const d = i * P + j2
      indices.push(a, d, b, b, d, cc)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(indices)
  return g
}

/**
 * A flat elliptical band: the wooden racetrack between the felt and the rail.
 * u runs along the band in tiles of roughly `tile` world units (a whole number
 * of them, so the grain has no seam); v runs across it.
 */
function makeEllipseBand(
  rxIn: number,
  rzIn: number,
  rxOut: number,
  rzOut: number,
  y: number,
  segs: number,
  tile: number,
): THREE.BufferGeometry {
  const mid = (t: number) =>
    new THREE.Vector2(((rxIn + rxOut) / 2) * Math.cos(t), ((rzIn + rzOut) / 2) * Math.sin(t))
  const lengths = [0]
  for (let i = 1; i <= segs; i += 1) {
    lengths.push(lengths[i - 1] + mid((i / segs) * Math.PI * 2).distanceTo(mid(((i - 1) / segs) * Math.PI * 2)))
  }
  const tiles = Math.max(1, Math.round(lengths[segs] / tile))

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (let i = 0; i <= segs; i += 1) {
    const t = (i / segs) * Math.PI * 2
    const u = (lengths[i] / lengths[segs]) * tiles
    positions.push(rxIn * Math.cos(t), y, rzIn * Math.sin(t), rxOut * Math.cos(t), y, rzOut * Math.sin(t))
    uvs.push(u, 0, u, 1)
    if (i < segs) {
      const a = i * 2
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

const BRASS = { color: '#d6ab5a', metalness: 0.9, roughness: 0.26 }

/** Angles round the rail (degrees) where its cup holders sit: between the players. */
const CUPS = [116, 64, 179, 1, 252, 288]
/** What stands in some of them: the drink's colour, how full it is, and whether it has ice. */
const DRINKS: { cup: number; color: string; fill: number; ice: boolean }[] = [
  { cup: 0, color: '#b5561a', fill: 0.42, ice: true },
  { cup: 1, color: '#7a1522', fill: 0.62, ice: false },
  { cup: 3, color: '#cfe6ea', fill: 0.7, ice: true },
  { cup: 4, color: '#c98a24', fill: 0.55, ice: true },
]
const RAIL_TOP = RAIL.y + RAIL.halfH
const CUP_R = 0.21

function cupSpot(deg: number): [number, number] {
  const a = (deg * Math.PI) / 180
  return [RAIL.rx * Math.cos(a), -RAIL.rz * Math.sin(a)]
}

/** A flanged brass ring with a dark well inside it. */
function CupHolders() {
  const ring = useRef<THREE.InstancedMesh>(null)
  const well = useRef<THREE.InstancedMesh>(null)
  const flange = useMemo(() => {
    const profile = [[0.86, -0.01], [0.86, 0.006], [0.92, 0.016], [1.12, 0.014], [1.2, 0.004], [1.2, -0.02]]
    return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r * CUP_R, y)).reverse(), 40)
  }, [])
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    CUPS.forEach((deg, i) => {
      const [x, z] = cupSpot(deg)
      ring.current?.setMatrixAt(i, m.makeTranslation(x, RAIL_TOP + 0.002, z))
      well.current?.setMatrixAt(i, m.makeTranslation(x, RAIL_TOP + 0.003, z))
    })
    for (const r of [ring, well]) {
      if (!r.current) continue
      r.current.instanceMatrix.needsUpdate = true
      r.current.computeBoundingSphere()
    }
  }, [])
  return (
    <>
      <instancedMesh ref={ring} args={[flange, undefined, CUPS.length]} receiveShadow>
        <meshStandardMaterial {...BRASS} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={well} args={[undefined, undefined, CUPS.length]}>
        <cylinderGeometry args={[CUP_R * 0.88, CUP_R * 0.88, 0.004, 32]} />
        <meshStandardMaterial color="#0c0806" roughness={0.6} />
      </instancedMesh>
    </>
  )
}

/** Tumblers in the cup holders, sunk halfway into the rail. */
function Drinks() {
  const glass = useMemo(() => {
    const p = [[0.0, 0], [0.13, 0], [0.142, 0.02], [0.158, 0.36], [0.15, 0.36], [0.135, 0.05], [0, 0.045]]
    return new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 36)
  }, [])
  return DRINKS.map(({ cup, color, fill, ice }) => {
    const [x, z] = cupSpot(CUPS[cup])
    const h = 0.3 * fill
    return (
      <group key={cup} position={[x, RAIL_TOP - 0.02, z]}>
        <mesh position-y={0.05 + h / 2}>
          <cylinderGeometry args={[0.137 + fill * 0.012, 0.133, h, 32]} />
          <meshStandardMaterial color={color} roughness={0.08} transparent opacity={0.86} emissive={color} emissiveIntensity={0.18} />
        </mesh>
        {ice &&
          [0, 1].map((i) => (
            <mesh key={i} position={[i ? 0.045 : -0.04, 0.05 + h - 0.012, i ? 0.03 : -0.025]} rotation={[0.3 + i, 0.7 * i + 0.3, 0.25]}>
              <boxGeometry args={[0.085, 0.085, 0.085]} />
              <meshStandardMaterial color="#eef7fa" roughness={0.1} transparent opacity={0.6} />
            </mesh>
          ))}
        <mesh geometry={glass} renderOrder={1}>
          <meshStandardMaterial color="#ffffff" roughness={0.04} transparent opacity={0.2} depthWrite={false} side={THREE.DoubleSide} envMapIntensity={2.5} />
        </mesh>
      </group>
    )
  })
}

/** Height of the lamp's rim: above the top of the picture once play starts, or on a tall screen above the slot machines. */
const LAMP_Y = { wide: 7.6, tall: 12.5 }

/**
 * The lamp over the table. It is seen in the opening shot, and at the top of a
 * tall screen; from the playing camera on a wide one it is just out of view.
 */
function Lamp() {
  const shade = useMemo(() => {
    const p = [[1, 0], [1, 0.1], [0.93, 0.16], [0.62, 0.72], [0.4, 0.92], [0.2, 0.98], [0.2, 1.1], [0, 1.1]]
    return new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 72)
  }, [])
  const wide = useThree((s) => s.size.width > s.size.height)
  return (
    <group position={[0, wide ? LAMP_Y.wide : LAMP_Y.tall, 0]}>
      <mesh geometry={shade} scale={[2.7, 1, 1.5]}>
        <meshStandardMaterial color="#123c2e" roughness={0.32} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={useMemo(() => new THREE.TubeGeometry(new EllipseCurve3D(2.7, 1.5, 0.02), 96, 0.05, 8, true), [])}>
        <meshStandardMaterial {...BRASS} />
      </mesh>
      <mesh rotation-x={Math.PI / 2} position-y={0.06} scale={[2.55, 1.38, 1]}>
        <circleGeometry args={[1, 48]} />
        <meshBasicMaterial color="#fff0cf" />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.4, 5, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 8, 8]} />
          <meshStandardMaterial {...BRASS} />
        </mesh>
      ))}
    </group>
  )
}

export function PokerTable() {
  const felt = useMemo(() => feltTexture(), [])
  const leather = useMemo(() => leatherTextures(), [])
  const wood = useMemo(() => walnutTexture(), [])
  const apronWood = useMemo(() => {
    const t = wood.clone()
    t.repeat.set(9, 1)
    return t
  }, [wood])

  // A fuller, softer cushion than a plain rounded box.
  const rail = useMemo(() => makeRoundedRailGeometry(RAIL.rx, RAIL.rz, RAIL.y, RAIL.halfW, RAIL.halfH, 0.2, 220, 8), [])
  const racetrack = useMemo(
    () => makeEllipseBand(TABLE.rx - 0.52, TABLE.rz - 0.52, TABLE.rx - 0.2, TABLE.rz - 0.2, TABLE.topY + 0.006, 256, 2.4),
    [],
  )
  // Brass: an inlay where the felt ends, a line under the rail, and two on the apron.
  const tube = (rx: number, rz: number, y: number, r: number) => new THREE.TubeGeometry(new EllipseCurve3D(rx, rz, y), 200, r, 10, true)
  const inlays = useMemo(
    () => [
      tube(TABLE.rx - 0.52, TABLE.rz - 0.52, TABLE.topY + 0.012, 0.022),
      tube(RAIL.rx + 0.2, RAIL.rz + 0.2, RAIL.y - RAIL.halfH - 0.01, 0.045),
      tube(TABLE.rx * 0.925 + 0.02, TABLE.rz * 0.925 + 0.02, TABLE.topY - TABLE.skirt - 0.05, 0.04),
    ],
    [],
  )
  const pedestal = useMemo(() => {
    const p = [[2.5, -3.7], [2.5, -3.58], [2.38, -3.5], [2.1, -3.42], [1.5, -3.2], [1.12, -2.8], [1.0, -2.3], [1.06, -1.8], [1.4, -1.3], [2.2, -1.0], [2.6, -0.92]]
    return new THREE.LatheGeometry(new THREE.SplineCurve(p.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(60), 64)
  }, [])

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} scale={[TABLE.rx, TABLE.rz, 1]} position-y={TABLE.topY} receiveShadow>
        <circleGeometry args={[1, 96]} />
        <meshStandardMaterial map={felt} roughness={0.96} />
      </mesh>

      {/* Lacquered walnut between the felt and the rail */}
      <mesh geometry={racetrack} receiveShadow>
        <meshPhysicalMaterial map={wood} roughness={0.4} clearcoat={0.9} clearcoatRoughness={0.12} />
      </mesh>
      {inlays.map((g) => (
        <mesh key={g.uuid} geometry={g}>
          <meshStandardMaterial {...BRASS} />
        </mesh>
      ))}

      {/* The apron below the felt (its top dropped to avoid z-fighting) */}
      <mesh position-y={TABLE.topY - TABLE.skirt / 2 - 0.05} scale={[TABLE.rx, 1, TABLE.rz]} castShadow receiveShadow>
        <cylinderGeometry args={[1, 0.92, TABLE.skirt, 96]} />
        <meshPhysicalMaterial map={apronWood} color="#a98672" roughness={0.42} clearcoat={0.6} clearcoatRoughness={0.25} />
      </mesh>

      <mesh geometry={rail} castShadow receiveShadow>
        <meshStandardMaterial map={leather.map} bumpMap={leather.bump} bumpScale={0.45} roughness={0.5} />
      </mesh>
      <Lamp />
      <CupHolders />
      <Drinks />

      <mesh geometry={pedestal} castShadow receiveShadow>
        <meshStandardMaterial color="#2a160d" roughness={0.7} />
      </mesh>
    </group>
  )
}
