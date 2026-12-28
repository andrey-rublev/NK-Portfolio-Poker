import { useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import * as THREE from 'three'
import { Scene, type SceneProps } from './Scene'
import { FOV, OPENING } from './view'

/**
 * The 3D table, loaded as its own chunk (see App). Frames are drawn only when
 * something moves (`frameloop="demand"`; every animation requests its own
 * frames, and the people walking round the room ask for 30 a second while the
 * table is in view), so a dialog over the table costs no GPU time at all.
 *
 * That is also why the render resolution is fixed rather than adaptive: a
 * frame-rate monitor reads a paused table as a terrible frame rate. The table
 * renders at up to 2x; a lifted card, once it has landed, gets the display's
 * full density (up to 3x), since its text is the whole point and a still frame
 * costs one render.
 */
export default function Stage({ onDrawn, ...scene }: SceneProps & { onDrawn: () => void }) {
  const nativeDpr = window.devicePixelRatio || 1
  const { focusedKey } = scene
  // Sharpen only after the card has landed: resizing the drawing buffer
  // mid-flight would stutter the lift.
  const [settledKey, setSettledKey] = useState<string | null>(null)
  useEffect(() => {
    if (!focusedKey) return
    const t = window.setTimeout(() => setSettledKey(focusedKey), 900)
    return () => window.clearTimeout(t)
  }, [focusedKey])
  // The table fades in once its first frame is drawn, rather than popping up
  // behind the welcome card whenever it finishes loading.
  const [drawn, setDrawn] = useState(false)
  const reading = focusedKey !== null && settledKey === focusedKey

  return (
    <Canvas
      frameloop="demand"
      shadows="percentage"
      dpr={Math.min(nativeDpr, reading ? 3 : 2)}
      // Neutral tone mapping keeps the felt green, card red and paper cream
      // true to their colours; the default (ACES) shifts saturated hues.
      gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping }}
      onCreated={() =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            setDrawn(true)
            onDrawn()
          }),
        )
      }
      style={{ opacity: drawn ? 1 : 0, transition: 'opacity 0.7s ease' }}
      camera={{ position: OPENING.toArray(), fov: FOV, near: 0.1, far: 100 }}
    >
      <Scene {...scene} />
    </Canvas>
  )
}
