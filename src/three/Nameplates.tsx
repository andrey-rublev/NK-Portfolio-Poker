import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { playerSpots } from './layout'
import { SETTLED, frameStep } from './frame'
import { PLATE_D as D, PLATE_H as H, PLATE_LEAN as LEAN, PLATE_W as W, plateSpots, type PlateSpot } from './plates'

/** Black lacquer, a brass line, and the name, as large as it will go. */
function plateTexture(name: string): THREE.Texture {
  const w = 768
  const h = Math.round((w * H) / W)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  const lacquer = ctx.createLinearGradient(0, 0, 0, h)
  lacquer.addColorStop(0, '#23201f')
  lacquer.addColorStop(1, '#100e0e')
  ctx.fillStyle = lacquer
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = '#d9b46a'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.roundRect(17, 17, w - 34, h - 34, 14)
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#fbeed0'
  let size = 132
  do {
    ctx.font = `800 ${size}px "Mulish Variable", system-ui, sans-serif`
    size -= 4
  } while (ctx.measureText(name).width > w - 110)
  ctx.fillText(name, w / 2, h / 2 + 132 * 0.35)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 16
  return tex
}

const REST = new THREE.Color(0.42, 0.42, 0.42)
const LIT = new THREE.Color(0.95, 0.9, 0.8)

interface PlateProps {
  spot: PlateSpot
  /** Nameplates only answer to clicks once the hand has actually been dealt. */
  interactive: boolean
  onSelect: () => void
}

function Plate({ spot, interactive, onSelect }: PlateProps) {
  const tex = useMemo(() => plateTexture(spot.name), [spot.name])
  const body = useMemo(() => new RoundedBoxGeometry(W + 0.06, H + 0.06, D, 4, 0.028), [])
  const group = useRef<THREE.Group>(null)
  const face = useRef<THREE.MeshStandardMaterial>(null)
  const [hovered, setHovered] = useState(false)
  const grow = useRef(0)
  const invalidate = useThree((s) => s.invalidate)

  useEffect(() => {
    invalidate()
  }, [invalidate, hovered, interactive])

  // Hover lifts the plate and lights its face. Frames are drawn on demand, so
  // keep asking for them until it has arrived.
  useFrame((state, delta) => {
    if (!group.current || !face.current) return
    const want = hovered && interactive ? 1 : 0
    grow.current = THREE.MathUtils.lerp(grow.current, want, 1 - Math.exp(-14 * frameStep(delta)))
    if (Math.abs(grow.current - want) < SETTLED) grow.current = want
    else state.invalidate()
    group.current.scale.setScalar(1 + grow.current * 0.1)
    group.current.position.y = spot.y + grow.current * 0.06
    face.current.emissive.lerpColors(REST, LIT, grow.current)
  })

  return (
    <group ref={group} position={[spot.x, spot.y, spot.z]} rotation-x={-LEAN}>
      <mesh geometry={body} castShadow>
        <meshStandardMaterial color="#d6ab5a" metalness={0.9} roughness={0.28} />
      </mesh>
      <mesh position-z={D / 2 + 0.002}>
        <planeGeometry args={[W, H]} />
        {/* Partly lit from within, so the name reads however the light falls. */}
        <meshStandardMaterial ref={face} map={tex} emissiveMap={tex} emissive={REST} roughness={0.85} envMapIntensity={0.3} />
      </mesh>
      {/* A finger-sized target. Hover is tracked even while the plate is inert,
          so one that goes inert under a resting pointer settles back down. */}
      <mesh
        visible={false}
        onClick={
          interactive
            ? (e) => {
                e.stopPropagation()
                onSelect()
              }
            : undefined
        }
        onPointerOver={(e) => {
          setHovered(true)
          if (!interactive) return
          e.stopPropagation()
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          setHovered(false)
          document.body.style.cursor = ''
        }}
      >
        <boxGeometry args={[W + 0.2, H + 0.24, 0.3]} />
      </mesh>
    </group>
  )
}

/** Each player, from the lap up: pressing one is the same as pressing their nameplate. */
function PlayerTargets({ interactive, onSelect }: { interactive: boolean; onSelect: (seatId: string) => void }) {
  if (!interactive) return null
  return playerSpots.map((p) => (
    <mesh
      key={p.seatId}
      visible={false}
      position={[p.x, 1.55, p.z]}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(p.seatId)
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = ''
      }}
    >
      <cylinderGeometry args={[0.72, 0.72, 2.9, 12]} />
    </mesh>
  ))
}

/** The five nameplates. They double as the scene's navigation: pressing one lifts that player's hand. */
export function Nameplates({ interactive, onSelect }: { interactive: boolean; onSelect: (seatId: string) => void }) {
  return (
    <>
      {plateSpots.map((s) => (
        <Plate key={s.seatId} spot={s} interactive={interactive} onSelect={() => onSelect(s.seatId)} />
      ))}
      <PlayerTargets interactive={interactive} onSelect={onSelect} />
    </>
  )
}
