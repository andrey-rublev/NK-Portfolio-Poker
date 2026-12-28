import * as THREE from 'three'
import { CAMERA_HOME, COMPACT_VIEW } from './layout'

/** A long lens from well back, so the two nearest players aren't thrown off the sides of the screen. */
export const FOV = 27
const FIRST_FOV = 40

/** Aimed above the felt, so the far players sit clear of the top of the screen. */
export const LOOK_AT = new THREE.Vector3(0, COMPACT_VIEW ? 0.95 : 1.12, -0.3)

/** Direction of the playing camera from the look-at point: low enough to see faces, high enough to read cards. */
const ELEVATION = THREE.MathUtils.degToRad(35)
export const HOME_UNIT = new THREE.Vector3(0, Math.sin(ELEVATION), Math.cos(ELEVATION))
const FIRST_DIST = new THREE.Vector3(...CAMERA_HOME).distanceTo(new THREE.Vector3(0, 0.1, -0.2))
const half = (deg: number) => Math.tan(THREE.MathUtils.degToRad(deg) / 2)
/** Stands back enough to seat all five players; a phone keeps the table larger instead. */
export const HOME_DIST = ((FIRST_DIST * half(FIRST_FOV)) / half(FOV)) * (COMPACT_VIEW ? 1 : 1.17)

/**
 * Where the camera waits behind the welcome card: far off and high up, so the
 * table is small and dim until the deal brings the camera in to it.
 */
export const OPENING = new THREE.Vector3(0, 25.7, 34.9)
