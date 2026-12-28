import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer } from '@react-three/drei'
import * as THREE from 'three'
import { PokerTable } from './PokerTable'
import { Card3D } from './Card3D'
import { Chips } from './Chips'
import { Players } from './Players'
import { Casino } from './Casino'
import {
  seatCards,
  communityCards,
  DECK_CARDS,
  DECK_POSITION,
  BURN_POSITION,
  BOARD_SCALE,
  CARD,
  FLOOR,
  TABLE,
  SECRET_CARD_KEY,
  secretSlot,
  playerSpots,
  COMPACT_VIEW,
  type CardSlot,
} from './layout'
import { secretSection } from '../data/portfolio'
import { getSharedBack, onCardFacesUpdated } from './cardTextures'
import { getCardGeometry } from './cardGeometry'
import { carpetTexture } from './textures'
import { Nameplates } from './Nameplates'
import { PLATE_HALF_W, plateSpots } from './plates'
import { DealCue } from './DealCue'
import { FOV, HOME_DIST, HOME_UNIT, LOOK_AT, OPENING } from './view'
import { motionOff } from './motion'
import { frameStep } from './frame'

const INTRO_SECONDS = 1.5
/** Fog distances past the camera's resting distance. */
const FOG_NEAR = 8.5
const FOG_FAR = 32.5
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

/** Table half-width (incl. rail) to keep within the horizontal field of view.
    Derived from the table, so the compact (phone) table needs less pull-back. */
const TABLE_HALF_W = TABLE.rx + 0.85

/**
 * The nearest nameplates stand nearer the camera than the middle of the table, so they
 * reach the sides of the screen before the rail does. For each: how far out it
 * extends, and how much nearer than the look-at point it sits.
 */
const PLATE_REACH = plateSpots.map((a) => ({
  halfW: Math.abs(a.x) + PLATE_HALF_W + 0.2,
  nearer: new THREE.Vector3(a.x, a.y, a.z).sub(LOOK_AT).dot(HOME_UNIT),
}))

/** The same for the players' heads. */
const HEAD_REACH = playerSpots.map((p) => ({
  halfW: Math.abs(p.x) + 0.55,
  nearer: new THREE.Vector3(p.x, 2.6, p.z).sub(LOOK_AT).dot(HOME_UNIT),
}))
/** Screens at least this wide for their height have room for the nearest players too. */
const WIDE = 1.4

/** The camera distance at which the whole table and every nameplate fit across the screen. */
function fitDistance(tanH: number, aspect: number): number {
  const reach = aspect >= WIDE && !COMPACT_VIEW ? [...PLATE_REACH, ...HEAD_REACH] : PLATE_REACH
  return Math.max(HOME_DIST, TABLE_HALF_W / tanH, ...reach.map((p) => p.halfW / tanH + p.nearer))
}

function Floor() {
  const tex = useMemo(() => carpetTexture(), [])
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={FLOOR} receiveShadow>
      <planeGeometry args={[160, 160]} />
      <meshStandardMaterial map={tex} color="#9a9a9a" roughness={0.95} metalness={0} />
    </mesh>
  )
}

function communityDealt(slot: CardSlot, boardStage: number): boolean {
  const cs = slot as { stage?: string }
  const need = cs.stage === 'flop' ? 1 : cs.stage === 'turn' ? 2 : 3
  return boardStage >= need
}

function Deck({ onPress }: { onPress: () => void }) {
  const back = useMemo(() => getSharedBack(), [])
  const deck = useRef<THREE.InstancedMesh>(null)

  // One instanced draw for the whole stack instead of one mesh per card.
  useLayoutEffect(() => {
    const m = deck.current
    if (!m) return
    const o = new THREE.Object3D()
    for (let i = 0; i < DECK_CARDS; i += 1) {
      o.position.set(0, i * CARD.thickness * 1.04, 0)
      o.rotation.set(-Math.PI / 2, 0, (i % 2 ? 1 : -1) * 0.012)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    }
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }, [])

  return (
    <group position={DECK_POSITION}>
      <instancedMesh ref={deck} args={[getCardGeometry(), undefined, DECK_CARDS]}>
        <meshStandardMaterial attach="material-0" map={back} roughness={0.6} />
        <meshStandardMaterial attach="material-1" color="#efe6d2" roughness={0.7} />
        <meshStandardMaterial attach="material-2" color="#efe6d2" roughness={0.7} />
      </instancedMesh>
      {/* Click target covering the deck. Invisible objects are never drawn but
          still catch pointer events. */}
      <mesh
        visible={false}
        position-y={DECK_CARDS * CARD.thickness * 1.04 + 0.2}
        rotation-x={-Math.PI / 2}
        onClick={(e) => {
          e.stopPropagation()
          onPress()
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          document.body.style.cursor = ''
        }}
      >
        <boxGeometry args={[CARD.w + 0.2, CARD.h + 0.2, 0.4]} />
      </mesh>
    </group>
  )
}

const burnRestAngle = (i: number) => (i % 2 ? 1 : -1) * 0.18 + 0.25

/**
 * Burn cards stack face-down under the pot. Each time the dealer burns a card
 * (boardStage increments) the newest card is tossed in from the deck with a
 * little arc and spin before settling onto the pile.
 */
function BurnPile({ boardStage }: { boardStage: number }) {
  const back = useMemo(() => getSharedBack(), [])
  const flyRef = useRef<THREE.Group>(null)
  const prog = useRef(1)
  const prev = useRef(boardStage)
  const invalidate = useThree((s) => s.invalidate)

  useEffect(() => {
    if (boardStage > prev.current) {
      prog.current = 0 // start the toss-in
      invalidate()
    }
    prev.current = boardStage
  }, [boardStage, invalidate])

  // Deck position expressed relative to the burn-pile group origin.
  const deckLocal = useMemo<[number, number, number]>(
    () => [
      DECK_POSITION[0] - BURN_POSITION[0],
      DECK_POSITION[1] - BURN_POSITION[1] + 0.35,
      DECK_POSITION[2] - BURN_POSITION[2],
    ],
    [],
  )

  const topIndex = boardStage - 1
  const restY = topIndex >= 0 ? topIndex * CARD.thickness * 1.04 : 0
  const restAngle = burnRestAngle(Math.max(0, topIndex))
  const spinFrom = restAngle + (topIndex % 2 ? -1 : 1) * 1.0

  useFrame((state, delta) => {
    const g = flyRef.current
    if (!g) return
    if (prog.current < 1) {
      prog.current = Math.min(1, prog.current + frameStep(delta) / 0.5)
      state.invalidate()
    }
    const p = easeOutCubic(prog.current)
    const arc = Math.sin(Math.min(1, prog.current) * Math.PI) * 0.7
    g.position.set(
      THREE.MathUtils.lerp(deckLocal[0], 0, p),
      THREE.MathUtils.lerp(deckLocal[1], restY, p) + arc,
      THREE.MathUtils.lerp(deckLocal[2], 0, p),
    )
    g.rotation.x = -Math.PI / 2
    g.rotation.z = THREE.MathUtils.lerp(spinFrom, restAngle, p)
  })

  return (
    <group position={BURN_POSITION}>
      {/* Settled burn cards (every card except the one currently flying in) */}
      {Array.from({ length: Math.max(0, boardStage - 1) }).map((_, i) => (
        <mesh
          key={i}
          geometry={getCardGeometry()}
          position-y={i * CARD.thickness * 1.04}
          rotation-x={-Math.PI / 2}
          rotation-z={burnRestAngle(i)}
          scale={BOARD_SCALE}
        >
          <meshStandardMaterial attach="material-0" map={back} roughness={0.6} />
          <meshStandardMaterial attach="material-1" map={back} roughness={0.6} />
          <meshStandardMaterial attach="material-2" color="#8c1a26" roughness={0.6} />
        </mesh>
      ))}
      {/* The most-recently burned card, tossed in from the deck */}
      {boardStage > 0 && (
        <group ref={flyRef}>
          <mesh geometry={getCardGeometry()} scale={BOARD_SCALE}>
            <meshStandardMaterial attach="material-0" map={back} roughness={0.6} />
            <meshStandardMaterial attach="material-1" map={back} roughness={0.6} />
            <meshStandardMaterial attach="material-2" color="#8c1a26" roughness={0.6} />
          </mesh>
        </group>
      )}
    </group>
  )
}

const _camDir = new THREE.Vector3()
const _home = new THREE.Vector3()

const vignetteMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  // An ellipse 75% of the screen wide and 70% tall, centred a little above
  // the middle: clear inside 58% of it, darkening to half black at its rim.
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      float r = length(vec2((vUv.x - 0.5) / 0.75, (vUv.y - 0.52) / 0.7));
      gl_FragColor = vec4(0.016, 0.008, 0.012, 0.5 * clamp((r - 0.58) / 0.42, 0.0, 1.0));
    }
  `,
})

/**
 * A soft vignette that draws the eye to the table. It is a screen-filling
 * plane halfway between the camera and the table, so it darkens the table and
 * the room but never a card lifted up to read, which comes to rest nearer the
 * camera -- the edges of the screen stay exactly as dark whether or not a card
 * is up.
 */
function Vignette() {
  const ref = useRef<THREE.Mesh>(null)
  useFrame(({ camera, size }) => {
    const m = ref.current
    if (!m) return
    const cam = camera as THREE.PerspectiveCamera
    const depth = cam.position.distanceTo(LOOK_AT) * 0.5
    const halfH = depth * Math.tan(((cam.fov * Math.PI) / 180) / 2)
    camera.getWorldDirection(_camDir)
    m.position.copy(camera.position).addScaledVector(_camDir, depth)
    m.quaternion.copy(camera.quaternion)
    m.scale.set(halfH * 2 * (size.width / Math.max(1, size.height)), halfH * 2, 1)
  })
  return (
    <mesh ref={ref} material={vignetteMaterial} frustumCulled={false} raycast={() => null}>
      <planeGeometry />
    </mesh>
  )
}

/**
 * An invisible plane that hovers just in front of the camera while a card is
 * focused, so a click ANYWHERE (felt, players, or the card itself) dismisses it.
 * Only mounted while something is focused, so it never blocks normal play.
 */
function DismissCatcher({ onDismiss }: { onDismiss: () => void }) {
  const ref = useRef<THREE.Mesh>(null)
  const camera = useThree((s) => s.camera)
  useFrame(() => {
    const m = ref.current
    if (!m) return
    camera.getWorldDirection(_camDir)
    m.position.copy(camera.position).addScaledVector(_camDir, 1.6)
    m.quaternion.copy(camera.quaternion)
  })
  return (
    <mesh
      ref={ref}
      visible={false}
      onClick={(e) => {
        e.stopPropagation()
        onDismiss()
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <planeGeometry args={[80, 80]} />
    </mesh>
  )
}

function CameraController({ dealt }: { dealt: boolean }) {
  const size = useThree((s) => s.size)
  const skipZoom = useRef(motionOff())
  const flown = useRef(0)

  useFrame((state, delta) => {
    const cam = state.camera as THREE.PerspectiveCamera
    const aspect = size.width / Math.max(1, size.height)
    const tanV = Math.tan((((cam.fov ?? FOV) * Math.PI) / 180) / 2)
    const tanH = tanV * aspect
    const dist = fitDistance(tanH, aspect)
    // Fog starts just beyond the table from wherever the camera rests, so a
    // tall screen's pulled-back camera doesn't sink the table into it (the
    // fly-in still starts out in the fog).
    const fog = state.scene.fog as THREE.Fog | null
    if (fog) {
      fog.near = dist + FOG_NEAR
      fog.far = dist + FOG_FAR
    }
    const hx = LOOK_AT.x + HOME_UNIT.x * dist
    const hy = LOOK_AT.y + HOME_UNIT.y * dist
    const hz = LOOK_AT.z + HOME_UNIT.z * dist
    // The fly-in starts only once the deal begins (not on page load behind the
    // intro), so the zoom accompanies the deal instead of preceding it.
    let e = 0
    if (skipZoom.current) {
      e = 1
    } else if (dealt) {
      // Counted in frames actually drawn, so a pause doesn't eat into the
      // flight: not the wait before it (frames are drawn on demand), nor the
      // slow first frame of a table that arrives after the deal has begun.
      flown.current = Math.min(1, flown.current + frameStep(delta) / INTRO_SECONDS)
      e = easeOutCubic(flown.current)
      if (e < 1) state.invalidate()
    }
    cam.position.copy(OPENING).lerp(_home.set(hx, hy, hz), e)
    cam.lookAt(LOOK_AT)
  })
  return null
}

export interface SceneProps {
  dealt: boolean
  focusedKey: string | null
  /** Rounds of betting so far: pre-flop, then one per street. */
  betStage: number
  /** Dealer burns a card. */
  burnStage: number
  /** Community card(s) revealed; also drives the deck size + hint. */
  revealStage: number
  /** Label for the cue pointing at the deck, or null when there is nothing to deal. */
  dealCue: string | null
  /** Whether the room around the table is in view and should keep moving. */
  ambient: boolean
  onToggle: (slot: CardSlot) => void
  /** Clicking a seat's nameplate lifts that seat's hand. */
  onSelectSeat: (seatId: string) => void
  onDeckPress: () => void
  onDismiss: () => void
  /** The slot machines have paid out the secret card: lift it to be read. */
  onJackpot: () => void
  /** The secret card has come all the way out. */
  onSecretLanded: () => void
}

export function Scene({
  dealt,
  focusedKey,
  betStage,
  burnStage,
  revealStage,
  dealCue,
  ambient,
  onToggle,
  onSelectSeat,
  onDeckPress,
  onDismiss,
  onJackpot,
  onSecretLanded,
}: SceneProps) {
  const invalidate = useThree((s) => s.invalidate)
  const [still] = useState(motionOff)
  // The slot machine that last paid out the secret card, which it goes back into.
  const [payoutX, setPayoutX] = useState<number | null>(null)
  const secret = useMemo(() => (payoutX === null ? null : secretSlot(secretSection, payoutX)), [payoutX])

  // Frames are drawn on demand. Each animation keeps requesting frames until it
  // settles; this starts them off whenever the hand moves on, and redraws when
  // the About photo finishes loading into its card.
  useEffect(() => {
    invalidate()
  }, [invalidate, dealt, focusedKey, betStage, burnStage, revealStage, dealCue])
  useEffect(() => onCardFacesUpdated(invalidate), [invalidate])

  return (
    <>
      <color attach="background" args={['#120b12']} />
      {/* near/far are set per frame from the camera distance (CameraController). */}
      <fog attach="fog" args={['#120b12', HOME_DIST + FOG_NEAR, HOME_DIST + FOG_FAR]} />

      {/* Studio reflections, filmed once into an environment map (no HDR
          download): a long softbox over the table, warm and cool panels to
          either side, and a strip behind the camera that puts a highlight in
          everyone's eyes. */}
      <Environment resolution={256} environmentIntensity={0.6}>
        <Lightformer form="rect" intensity={3.2} color="#ffe2b8" position={[0, 9, 1]} target={[0, 0, 0]} scale={[12, 6, 1]} />
        <Lightformer form="rect" intensity={1.6} color="#9dbcff" position={[-11, 4, -6]} target={[0, 0, 0]} scale={[8, 5, 1]} />
        <Lightformer form="rect" intensity={1.5} color="#ffb37a" position={[11, 4, -5]} target={[0, 0, 0]} scale={[8, 5, 1]} />
        <Lightformer form="rect" intensity={1.2} color="#fff1dc" position={[0, 5, 12]} target={[0, 0, 0]} scale={[14, 2, 1]} />
      </Environment>

      {/* Soft fill, so nothing falls to black. */}
      <hemisphereLight args={['#dfe3ec', '#3b2a24', 0.6]} />
      {/* The lamp over the table: near white, so the cards stay white. */}
      <spotLight position={[0, 12.5, 1.2]} angle={0.56} penumbra={0.95} intensity={150} distance={42} decay={2} color="#fff1de" />
      {/* A little of it bounced off the felt, under the players' chins. */}
      <pointLight position={[0, 2.6, 0.4]} intensity={6} distance={12} decay={1.6} color="#ffe6c8" />
      {/* The key: from over the camera's shoulder, onto their faces. */}
      <directionalLight
        position={[5, 10.5, 10.5]}
        intensity={1.75}
        color="#fff0dc"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.035}
        shadow-radius={4}
        shadow-camera-near={1}
        shadow-camera-far={34}
        shadow-camera-left={-10.5}
        shadow-camera-right={10.5}
        shadow-camera-top={9.5}
        shadow-camera-bottom={-9.5}
      />
      {/* Rim lights from the room behind, to lift the players off the dark. */}
      <directionalLight position={[-7, 6, -9]} intensity={1.5} color="#b4c6ff" />
      <directionalLight position={[8, 6, -8]} intensity={1.4} color="#ffc39a" />

      <Floor />
      <Casino
        animate={ambient}
        still={still}
        onJackpot={(x) => {
          setPayoutX(x)
          onJackpot()
        }}
      />
      <PokerTable />
      <Chips rounds={betStage} />
      <Players rounds={betStage} reading={focusedKey !== null} still={still} />
      <Nameplates interactive={dealt && focusedKey === null} onSelect={onSelectSeat} />
      <Deck onPress={onDeckPress} />
      {dealCue && <DealCue label={dealCue} onPress={onDeckPress} />}
      <BurnPile boardStage={burnStage} />

      {seatCards.map((slot) => (
        <Card3D
          key={slot.id}
          slot={slot}
          dealt={dealt}
          focused={focusedKey === slot.handId}
          interactive
          onToggle={onToggle}
        />
      ))}

      {communityCards.map((slot) => {
        const isDealt = communityDealt(slot, revealStage)
        return (
          <Card3D
            key={slot.id}
            slot={slot}
            dealt={isDealt}
            focused={focusedKey === slot.id}
            interactive={isDealt}
            onToggle={onToggle}
          />
        )
      })}

      {secret && (
        <Card3D
          slot={secret}
          dealt
          focused={focusedKey === SECRET_CARD_KEY}
          interactive={false}
          onToggle={onToggle}
          onLanded={onSecretLanded}
        />
      )}

      {focusedKey && <DismissCatcher onDismiss={onDismiss} />}

      <CameraController dealt={dealt} />
      <Vignette />
    </>
  )
}
