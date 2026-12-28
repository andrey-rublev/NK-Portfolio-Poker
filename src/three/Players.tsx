import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { COMPACT_VIEW, chipSpots, playerSpots } from './layout'
import { frameStep } from './frame'
import { PLAYER_MODELS, getModel, toGeometry } from './models'
import type { SculptMesh, Vec3 } from './sculpt'

/*
 * The five players. Each is a sculpted model (scripts/sculpt) carried by
 * fourteen joints; everyone's joints share one skeleton, so all five are drawn
 * together, one mesh per material. They breathe, blink, look round the table,
 * drum their fingers, reach out to throw in their bets, and each has a way of
 * sitting and a habit of their own (see MANNERS).
 */

/** Joints, numbered as in scripts/sculpt/people.mjs. */
const J = { hips: 0, chest: 1, neck: 2, head: 3, upperA: 4, foreA: 5, handA: 6, upperB: 7, foreB: 8, handB: 9, eyeA: 10, eyeB: 11, brow: 12, mouth: 13 }
const JOINTS = 14

/** Figures are modelled in their own units, then set at this height and scale. */
const FIG_Y = -0.35
const FIG_SCALE = 1.95
/** How far the head is already tilted down in the model. */
const HEAD_TILT = -0.06

/** Seconds a player's arm takes to throw a bet, and when in that the chips go. */
const THROW_SECONDS = 1.0
const THROW_RELEASE = 0.24
/** The gap between one player's bet and the next (see Chips: THROW_GAP). */
const THROW_GAP = 0.05

/**
 * Skin lets light in: it wraps a little way past where a hard surface would go
 * dark, and that edge glows warm. This bends the direct light to match.
 */
function skinMaterial(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, color: new THREE.Color(1.16, 1.14, 1.12) })
  m.onBeforeCompile = (shader) => {
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );',
      `float facing = dot( geometryNormal, directLight.direction );
      vec3 wrapped = saturate( ( vec3( facing ) + vec3( 0.4, 0.28, 0.24 ) ) / vec3( 1.4, 1.28, 1.24 ) );
      reflectedLight.directDiffuse += wrapped * directLight.color * BRDF_Lambert( material.diffuseContribution );`,
    )
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', chunk)
  }
  return m
}

const MATERIALS: Record<string, () => THREE.Material> = {
  skin: skinMaterial,
  cloth: () =>
    COMPACT_VIEW
      ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })
      : new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.9, sheen: 0.22, sheenRoughness: 0.5, sheenColor: '#b9b2c4' }),
  nylon: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }),
  hair: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66 }),
  gloss: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2 }),
  metal: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.85 }),
  leather: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }),
  eye: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, emissive: '#ffffff', emissiveIntensity: 0.02 }),
}

/** Everyone's meshes of one material, joined, each player's joints numbered after the last's. */
function joinPlayers(): { mat: string; geometry: THREE.BufferGeometry }[] {
  const by = new Map<string, { m: SculptMesh; seat: number }[]>()
  playerSpots.forEach((_, seat) => {
    for (const m of getModel(PLAYER_MODELS[seat % PLAYER_MODELS.length]).meshes) by.set(m.mat, [...(by.get(m.mat) ?? []), { m, seat }])
  })
  return [...by].map(([mat, list]) => {
    const n = list.reduce((a, { m }) => a + m.position.length / 3, 0)
    const position = new Float32Array(n * 3)
    const normal = new Float32Array(n * 3)
    const color = new Float32Array(n * 3)
    const joints = new Uint8Array(n * 4)
    const shares = new Float32Array(n * 4)
    const index = new Uint32Array(list.reduce((a, { m }) => a + m.index.length, 0))
    let v = 0
    let t = 0
    for (const { m, seat } of list) {
      position.set(m.position, v * 3)
      normal.set(m.normal, v * 3)
      color.set(m.color, v * 3)
      const count = m.position.length / 3
      for (let i = 0; i < count; i += 1) {
        joints[(v + i) * 4] = m.jointA[i] + seat * JOINTS
        joints[(v + i) * 4 + 1] = m.jointB[i] + seat * JOINTS
        shares[(v + i) * 4] = 1 - m.share[i]
        shares[(v + i) * 4 + 1] = m.share[i]
      }
      for (let i = 0; i < m.index.length; i += 1) index[t + i] = m.index[i] + v
      v += count
      t += m.index.length
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4))
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(shares, 4))
    geometry.setIndex(new THREE.BufferAttribute(index, 1))
    return { mat, geometry }
  })
}

/** Where a hand is, in the model's space, and how it is turned from lying flat on the rail. */
interface Hold {
  at: THREE.Vector3
  turn: THREE.Quaternion
}
const hold = (at: Vec3, x: number, y: number, z = 0): Hold => ({
  at: new THREE.Vector3(...at),
  turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')),
})

interface Manner {
  /** How far they lean in over the table (radians). */
  lean: number
  /** A thing they do now and then: which arm, and where its hand goes (moving with the head, or not). */
  habit: { arm: 0 | 1; to: Hold; withHead: boolean }
}

/** In table order: About, Experience, Projects, Skills, Education. */
const MANNERS: Manner[] = [
  // Adjusts an earphone.
  { lean: 0.05, habit: { arm: 1, to: hold([-0.4, 1.2, 0.06], -1.5, 0.35), withHead: true } },
  // Straightens the tie.
  { lean: 0.02, habit: { arm: 0, to: hold([0.1, 0.8, 0.32], -1.2, -0.6), withHead: false } },
  // Strokes the beard.
  { lean: 0.06, habit: { arm: 0, to: hold([0.14, 1.0, 0.33], -1.3, -0.5), withHead: true } },
  // Pushes the sunglasses up.
  { lean: 0, habit: { arm: 0, to: hold([0.27, 1.25, 0.3], -1.35, -0.5), withHead: true } },
  // Tugs the brim of the cap.
  { lean: 0.04, habit: { arm: 0, to: hold([0.25, 1.36, 0.36], -1.2, -0.4), withHead: true } },
]
/** Seconds a habit takes, and the least and most time between them. */
const HABIT_SECONDS = 2.6
const HABIT_GAP = [11, 26]

const vec = (v: Vec3) => new THREE.Vector3(...v)

interface Arm {
  shoulder: THREE.Vector3
  elbow: THREE.Vector3
  wrist: THREE.Vector3
  upper: number
  fore: number
  joints: [number, number, number]
}

interface Player {
  /** The figure's place in the world, and back again. */
  world: THREE.Matrix4
  local: THREE.Matrix4
  chest: THREE.Vector3
  neck: THREE.Vector3
  head: THREE.Vector3
  /** The middle of the skull, which the eyes slide round. */
  skull: THREE.Vector3
  mouth: THREE.Vector3
  eyes: [THREE.Vector3, THREE.Vector3]
  arms: [Arm, Arm]
  /** Which arm throws bets: the one nearer the chips. */
  throwing: 0 | 1
  /** Personal timing, so no two move together. */
  phase: number
  gaze: { yaw: number; pitch: number; target: THREE.Vector3; until: number; onPointer: boolean }
  blinkAt: number
  /** How pleased they look: 0 to 1. */
  joy: number
  drum: { at: number; arm: 0 | 1 }
  manner: Manner
  habitAt: number
}

function makePlayer(seat: number): Player {
  const spot = playerSpots[seat]
  const { joints } = getModel(PLAYER_MODELS[seat % PLAYER_MODELS.length])
  const world = new THREE.Matrix4().compose(
    new THREE.Vector3(spot.x, FIG_Y, spot.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.faceYaw),
    new THREE.Vector3(FIG_SCALE, FIG_SCALE, FIG_SCALE),
  )
  const local = world.clone().invert()
  const arm = (k: 'A' | 'B'): Arm => {
    const shoulder = vec(joints[`shoulder${k}`])
    const elbow = vec(joints[`elbow${k}`])
    const wrist = vec(joints[`wrist${k}`])
    return { shoulder, elbow, wrist, upper: shoulder.distanceTo(elbow), fore: elbow.distanceTo(wrist), joints: k === 'A' ? [J.upperA, J.foreA, J.handA] : [J.upperB, J.foreB, J.handB] }
  }
  const chips = chipSpots.find((c) => c.seatId === spot.seatId)
  const side = chips ? new THREE.Vector3(chips.x, 0, chips.z).applyMatrix4(local).x : 1
  return {
    world,
    local,
    chest: vec(joints.chest),
    neck: vec(joints.neck),
    head: vec(joints.head),
    skull: vec(joints.skull),
    mouth: vec(joints.mouth),
    eyes: [vec(joints.eyeA), vec(joints.eyeB)],
    arms: [arm('A'), arm('B')],
    throwing: side >= 0 ? 0 : 1,
    phase: seat * 1.7,
    gaze: { yaw: 0, pitch: 0.12, target: new THREE.Vector3(0, 0, spot.z > 0 ? 3.4 : 0.4), until: 1 + seat * 0.6, onPointer: false },
    blinkAt: 1.2 + seat * 0.83,
    joy: 0,
    drum: { at: 5 + seat * 3.1, arm: seat % 2 ? 1 : 0 },
    manner: MANNERS[seat % MANNERS.length],
    habitAt: 7 + ((seat * 3) % 5) * 4.5,
  }
}

const { clamp, smoothstep } = THREE.MathUtils
const bump = (t: number) => (t <= 0 || t >= 1 ? 0 : Math.sin(t * Math.PI) ** 2)

const _q = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _hand = new THREE.Quaternion()
const _e = new THREE.Euler(0, 0, 0, 'YXZ')
const _m = new THREE.Matrix4()
const _chest = new THREE.Matrix4()
const _neck = new THREE.Matrix4()
const _head = new THREE.Matrix4()
const _t = new THREE.Matrix4()
const _s = new THREE.Vector3()
const _w = new THREE.Vector3()
const _d = new THREE.Vector3()
const _pole = new THREE.Vector3()
const _elbow = new THREE.Vector3()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _look = new THREE.Vector3()

/** A turn by `q` about the point `from`, which ends up at `to`. */
function turnAbout(out: THREE.Matrix4, from: THREE.Vector3, to: THREE.Vector3, q: THREE.Quaternion) {
  out.makeRotationFromQuaternion(q)
  _t.makeTranslation(-from.x, -from.y, -from.z)
  out.multiply(_t)
  out.elements[12] += to.x
  out.elements[13] += to.y
  out.elements[14] += to.z
  return out
}
/** Stretch by (x, y) about a point, before `m`. */
function stretch(m: THREE.Matrix4, at: THREE.Vector3, x: number, y: number) {
  _t.makeScale(x, y, 1)
  _t.elements[12] = at.x * (1 - x)
  _t.elements[13] = at.y * (1 - y)
  return m.multiply(_t)
}
const euler = (x: number, y: number, z = 0) => _q.setFromEuler(_e.set(x, y, z))

/** The pointer has started to move: most of them look. */
function notice(players: Player[]) {
  for (const p of players) p.gaze.onPointer = Math.random() < 0.7
}

interface PlayersProps {
  /** Rounds of betting so far; a new one has everyone throw in chips. */
  rounds: number
  /** A card is up being read: everyone looks at it. */
  reading: boolean
  /** Motion is turned off: they sit still. */
  still: boolean
}

export function Players({ rounds, reading, still }: PlayersProps) {
  // Built once; the table is never unmounted, so it is kept for the page's life.
  const rig = useMemo(() => {
    const bones = Array.from({ length: playerSpots.length * JOINTS }, () => {
      const b = new THREE.Bone()
      b.matrixAutoUpdate = false
      b.matrixWorldAutoUpdate = false
      return b
    })
    // Each joint's matrix carries a point from the model straight to the
    // world, so there is nothing to undo first.
    const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()))
    const meshes = joinPlayers().map(({ mat, geometry }) => {
      const mesh = new THREE.SkinnedMesh(geometry, MATERIALS[mat]())
      mesh.bind(skeleton, new THREE.Matrix4())
      // They move, so a cached bounding sphere would go stale.
      mesh.frustumCulled = false
      mesh.castShadow = mat !== 'eye'
      mesh.receiveShadow = mat !== 'eye'
      return mesh
    })
    return { bones, meshes }
  }, [])
  const castRef = useRef<Player[]>([])
  const state = useRef({ time: 0, betAt: -10, rounds, pointerAt: -10, px: 0, py: 0 })

  useEffect(() => {
    const s = state.current
    if (rounds > s.rounds) s.betAt = s.time
    s.rounds = rounds
  }, [rounds])

  const pose = (time: number, dt: number, pointer: THREE.Vector3 | null) => {
    const s = state.current
    castRef.current.forEach((p, seat) => {
      const put = (joint: number, m: THREE.Matrix4) => rig.bones[seat * JOINTS + joint].matrixWorld.multiplyMatrices(p.world, m)
      const breath = Math.sin(time * 1.35 + p.phase)

      // Throwing a bet: the arm lifts, flicks forward, and settles back.
      const thrown = (time - s.betAt - seat * THROW_GAP + THROW_RELEASE) / THROW_SECONDS
      const reach = bump(thrown)
      const flick = bump((thrown - 0.12) / 0.45)

      // Body: a slow breath, a slight sway, a lean into the throw.
      const sway = Math.sin(time * 0.31 + p.phase * 2.1) * 0.014
      euler(p.manner.lean + breath * 0.007 + reach * 0.17, sway * 1.4 + (p.throwing ? 1 : -1) * reach * 0.07, sway)
      _a.copy(p.chest)
      _a.y += breath * 0.0022
      turnAbout(_chest, p.chest, _a, _q)
      put(J.hips, _m.identity())
      put(J.chest, _chest)

      // Head: turn toward whatever they are looking at.
      const g = p.gaze
      if (reading) _look.set(0, 3.4, 4.2)
      else if (pointer && g.onPointer) _look.copy(pointer)
      else _look.copy(g.target)
      _look.applyMatrix4(p.local).sub(p.head)
      const wantYaw = clamp(Math.atan2(_look.x, _look.z), -1.05, 1.05)
      const wantPitch = clamp(Math.atan2(-_look.y + 0.06, Math.hypot(_look.x, _look.z)) - HEAD_TILT, -0.5, 0.22)
      // Leaning in tips the head down with the body: bring it back up.
      const level = p.manner.lean * 0.9
      const ease = 1 - Math.exp(-4.2 * dt)
      g.yaw += (wantYaw * 0.72 - g.yaw) * ease
      // Looking down is mostly left to the eyes, so faces stay in view.
      g.pitch += (wantPitch * (wantPitch > 0 ? 0.25 : 0.75) - g.pitch) * ease
      const nod = Math.sin(time * 0.9 + p.phase) * 0.01
      euler(g.pitch * 0.4 + nod - level * 0.5, g.yaw * 0.4, -g.yaw * 0.05)
      turnAbout(_neck, p.neck, p.neck, _q).premultiply(_chest)
      put(J.neck, _neck)
      euler(g.pitch * 0.6 - level * 0.5, g.yaw * 0.6, Math.sin(time * 0.23 + p.phase) * 0.035)
      turnAbout(_head, p.head, p.head, _q).premultiply(_neck)
      put(J.head, _head)

      // Eyes run ahead of the head, sliding round the face, and close to blink.
      const eyeYaw = clamp(wantYaw - g.yaw, -0.42, 0.42) * 0.22
      const eyePitch = clamp(wantPitch - g.pitch, -0.2, 0.2) * 0.3
      const blink = bump((time - p.blinkAt) / 0.17)
      if (time > p.blinkAt + 0.17) p.blinkAt = time + 1.8 + Math.random() * 4
      p.eyes.forEach((eye, k) => {
        turnAbout(_m, p.skull, p.skull, euler(eyePitch, eyeYaw)).premultiply(_head)
        put(k ? J.eyeB : J.eyeA, stretch(_m, eye, 1, 1 - blink * 0.9))
      })
      const pleased = Math.max(reading ? 1 : 0, reach)
      p.joy += (pleased - p.joy) * ease
      put(J.brow, _m.makeTranslation(0, p.joy * 0.014 + Math.max(0, -g.pitch) * 0.012, 0).premultiply(_head))
      put(J.mouth, stretch(_m.copy(_head), p.mouth, 1 + p.joy * 0.3, 1 + p.joy * 0.35))

      // Arms: shoulders ride on the chest, hands stay on the rail unless
      // they're throwing, and the elbows find their own place between.
      const habit = (time - p.habitAt) / HABIT_SECONDS
      if (habit > 1) p.habitAt = time + HABIT_GAP[0] + Math.random() * (HABIT_GAP[1] - HABIT_GAP[0])
      // Up, a moment there, and back down.
      const doing = reach ? 0 : smoothstep(habit, 0, 0.3) * (1 - smoothstep(habit, 0.68, 1))
      const drumming = (time - p.drum.at) / 1.5
      if (drumming > 1) p.drum = { at: time + 6 + Math.random() * 10, arm: Math.random() < 0.5 ? 0 : 1 }
      p.arms.forEach((arm, k) => {
        const acts = k === p.throwing
        _s.copy(arm.shoulder).applyMatrix4(_chest)
        _w.copy(arm.wrist)
        _hand.identity()
        const { habit: h } = p.manner
        if (h.arm === k && doing > 0) {
          _b.copy(h.to.at)
          if (h.withHead) _b.applyMatrix4(_head)
          _w.lerp(_b, doing)
          // Out and round, rather than through the chest.
          _w.z += Math.sin(doing * Math.PI) * 0.1
          _hand.slerp(h.to.turn, doing)
        }
        if (acts) {
          _w.y += reach * 0.19 + flick * 0.03
          _w.z += reach * 0.1 + flick * 0.16
          _w.x *= 1 + reach * 0.2
        }
        _d.subVectors(_w, _s)
        const longest = (arm.upper + arm.fore) * 0.995
        const span = Math.min(_d.length(), longest)
        _d.normalize()
        _w.copy(_s).addScaledVector(_d, span)
        // The elbow bends toward where it bends in the model.
        _pole.copy(arm.elbow).sub(arm.shoulder)
        _pole.addScaledVector(_d, -_pole.dot(_d)).normalize()
        const along = (arm.upper ** 2 - arm.fore ** 2 + span ** 2) / (2 * span)
        const out = Math.sqrt(Math.max(0, arm.upper ** 2 - along ** 2))
        _elbow.copy(_s).addScaledVector(_d, along).addScaledVector(_pole, out)
        _a.subVectors(arm.elbow, arm.shoulder).normalize()
        _b.subVectors(_elbow, _s).normalize()
        put(arm.joints[0], turnAbout(_m, arm.shoulder, _s, _q2.setFromUnitVectors(_a, _b)))
        _a.subVectors(arm.wrist, arm.elbow).normalize()
        _b.subVectors(_w, _elbow).normalize()
        put(arm.joints[1], turnAbout(_m, arm.elbow, _elbow, _q2.setFromUnitVectors(_a, _b)))
        const tap = p.drum.arm === k && drumming > 0 && drumming < 1 && !reach && !doing ? Math.max(0, Math.sin(drumming * Math.PI * 8)) * 0.13 : 0
        put(arm.joints[2], turnAbout(_m, arm.wrist, _w, euler(-tap + (acts ? reach * 0.5 - flick * 0.95 : 0), 0).multiply(_hand)))
      })
    })
  }

  // Seat everyone before the first frame.
  useLayoutEffect(() => {
    if (castRef.current.length) return
    castRef.current = playerSpots.map((_, i) => makePlayer(i))
    pose(0, 1, null)
  })

  useFrame(({ pointer, raycaster, camera }, delta) => {
    if (still) return
    const s = state.current
    const dt = frameStep(delta)
    s.time += dt

    // A moving pointer catches some eyes: where it falls on the table.
    if (pointer.x !== s.px || pointer.y !== s.py) {
      if (s.time - s.pointerAt > 2) notice(castRef.current)
      s.px = pointer.x
      s.py = pointer.y
      s.pointerAt = s.time
    }
    let at: THREE.Vector3 | null = null
    if (s.time - s.pointerAt < 2 && s.time > 3) {
      raycaster.setFromCamera(pointer, camera)
      const { origin, direction } = raycaster.ray
      const k = (0.1 - origin.y) / direction.y
      if (k > 0 && k < 40) at = _pointer.copy(origin).addScaledVector(direction, k)
    }

    // Otherwise they look round: the pot, their own cards, each other.
    const betting = s.time - s.betAt < 1.6
    castRef.current.forEach((p, seat) => {
      if (betting) {
        p.gaze.target.set(0.5, 0.1, 1.1)
        p.gaze.until = s.time + 0.8 + seat * 0.35
        p.gaze.onPointer = false
        return
      }
      if (s.time < p.gaze.until) return
      p.gaze.until = s.time + 1.8 + Math.random() * 4
      const r = Math.random()
      if (r < 0.28) p.gaze.target.set(Math.random() * 3 - 1.5, 0.1, Math.random() * 1.6)
      else if (r < 0.48) p.gaze.target.set(playerSpots[seat].x * 0.62, 0.1, playerSpots[seat].z * 0.62)
      else if (r < 0.82) {
        const other = (seat + 1 + Math.floor(Math.random() * (playerSpots.length - 1))) % playerSpots.length
        p.gaze.target.set(playerSpots[other].x, 2.6, playerSpots[other].z)
      } else p.gaze.target.copy(camera.position)
      // The near two sit side-on: they favour the camera's side, so their faces show.
      if (playerSpots[seat].z > 0) p.gaze.target.z += 3
    })
    pose(s.time, dt, at)
  })

  return (
    <>
      {rig.meshes.map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
      <Chairs />
    </>
  )
}

const _pointer = new THREE.Vector3()

/** A chair under everyone, one instanced mesh per material. */
function Chairs() {
  const meshes = useMemo(
    () =>
      getModel('chair').meshes.map((m) => {
        const mesh = new THREE.InstancedMesh(toGeometry(m), MATERIALS[m.mat](), playerSpots.length)
        playerSpots.forEach((_, i) => mesh.setMatrixAt(i, makePlayer(i).world))
        mesh.computeBoundingSphere()
        mesh.castShadow = true
        mesh.receiveShadow = true
        return mesh
      }),
    [],
  )
  return meshes.map((mesh) => <primitive key={mesh.uuid} object={mesh} />)
}
