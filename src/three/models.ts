import * as THREE from 'three'
import { loadSculpt, type Sculpt, type SculptMesh } from './sculpt'
import hoodie from './models/hoodie.bin?url'
import blazer from './models/blazer.bin?url'
import sweater from './models/sweater.bin?url'
import puffer from './models/puffer.bin?url'
import polo from './models/polo.bin?url'
import chair from './models/chair.bin?url'
import guestA from './models/guestA.bin?url'
import guestB from './models/guestB.bin?url'
import dealer from './models/dealer.bin?url'
import walker from './models/walker.bin?url'

/** The players' files, in table order (About, Experience, Projects, Skills, Education). */
const FILES = { hoodie, blazer, sweater, puffer, polo, chair, guestA, guestB, dealer, walker }
export type ModelName = keyof typeof FILES
export const PLAYER_MODELS: ModelName[] = ['hoodie', 'blazer', 'sweater', 'puffer', 'polo']

const loaded = new Map<ModelName, Sculpt>()

/** Fetch every model. The scene is only shown once this has finished (see load.ts). */
export async function loadModels(): Promise<void> {
  await Promise.all(
    (Object.entries(FILES) as [ModelName, string][]).map(async ([name, url]) => {
      if (!loaded.has(name)) loaded.set(name, await loadSculpt(url))
    }),
  )
}

export function getModel(name: ModelName): Sculpt {
  const m = loaded.get(name)
  if (!m) throw new Error(`Model "${name}" is not loaded`)
  return m
}

/** A mesh as plain, unjointed geometry. */
export function toGeometry(m: SculptMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3))
  g.setAttribute('color', new THREE.BufferAttribute(m.color, 3))
  g.setIndex(new THREE.BufferAttribute(m.index, 1))
  return g
}
