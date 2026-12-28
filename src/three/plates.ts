import { COMPACT_VIEW, RAIL, TABLE, seatAnchors } from './layout'

/** Larger plates on phones, so they stay readable from further away. */
const SCALE = COMPACT_VIEW ? 1.25 : 1
export const PLATE_W = 1.5 * SCALE
export const PLATE_H = 0.44 * SCALE
export const PLATE_D = 0.07
export const PLATE_HALF_W = PLATE_W / 2
/** Plates lean back to face the camera. */
export const PLATE_LEAN = 0.6

export interface PlateSpot {
  seatId: string
  name: string
  x: number
  y: number
  z: number
}

/**
 * Where each player's nameplate stands: on top of the rail, clear of the cards,
 * and always square to the camera so the names read level. The far three have
 * theirs in front of them, between their hands. The near two sit side-on, so
 * theirs stand round the rail from them, toward the camera.
 */
export const plateSpots: PlateSpot[] = seatAnchors.map((a) => {
  const near = a.z > 0
  // The angle round the table (measured as the seats are).
  let deg = (Math.atan2(-a.z / TABLE.rz, a.x / TABLE.rx) * 180) / Math.PI
  if (near) deg += (a.x < 0 ? 1 : -1) * 22
  const t = (deg * Math.PI) / 180
  return {
    seatId: a.seatId,
    name: a.section.label,
    // The phone's larger plates shift toward the middle, clear of the players' outer hands.
    x: RAIL.rx * Math.cos(t) - (COMPACT_VIEW && !near ? Math.sign(Math.round(a.x)) * 0.36 : 0),
    y: RAIL.y + RAIL.halfH + (PLATE_H / 2) * Math.cos(PLATE_LEAN) + 0.03,
    z: -RAIL.rz * Math.sin(t),
  }
})
