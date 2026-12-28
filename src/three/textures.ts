import * as THREE from 'three'
import { TABLE } from './layout'

/** A seeded random source, so the painted textures are the same every visit. */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!]
}

function texture(c: HTMLCanvasElement, color = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c)
  if (color) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

function suit(ctx: CanvasRenderingContext2D, kind: number, x: number, y: number, s: number, turn: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(turn)
  ctx.scale(s, s)
  ctx.beginPath()
  if (kind === 0 || kind === 1) {
    // A heart, or upside down with a stem, a spade.
    if (kind === 1) ctx.scale(1, -1)
    ctx.moveTo(0, 0.9)
    ctx.bezierCurveTo(-1.5, -0.1, -0.85, -1.05, 0, -0.42)
    ctx.bezierCurveTo(0.85, -1.05, 1.5, -0.1, 0, 0.9)
  } else if (kind === 2) {
    ctx.moveTo(0, -1)
    ctx.quadraticCurveTo(0.25, -0.25, 0.72, 0)
    ctx.quadraticCurveTo(0.25, 0.25, 0, 1)
    ctx.quadraticCurveTo(-0.25, 0.25, -0.72, 0)
    ctx.quadraticCurveTo(-0.25, -0.25, 0, -1)
  } else {
    for (const [cx, cy] of [[0, -0.46], [-0.46, 0.16], [0.46, 0.16]]) {
      ctx.moveTo(cx + 0.42, cy)
      ctx.arc(cx, cy, 0.42, 0, Math.PI * 2)
    }
  }
  ctx.fill()
  if (kind === 1 || kind === 3) {
    ctx.beginPath()
    if (kind === 1) ctx.scale(1, -1)
    ctx.moveTo(-0.3, 0.95)
    ctx.quadraticCurveTo(0, 0.7, 0, 0.1)
    ctx.quadraticCurveTo(0, 0.7, 0.3, 0.95)
    ctx.fill()
  }
  ctx.restore()
}

/** How far out the printed betting line runs, as a share of the felt. */
const LINE_AT = 0.47

/** The playing surface: emerald cloth, a tone-on-tone weave, and a printed betting line of suits. */
export function feltTexture(): THREE.Texture {
  // The canvas has the table's proportions, so nothing printed on it is stretched.
  const W = 2048
  const H = Math.round((W * TABLE.rz) / TABLE.rx)
  const [c, ctx] = canvas(W, H)
  const rand = seeded(3)
  const u = W / (TABLE.rx * 2) // pixels to a world unit
  ctx.fillStyle = '#0c5c44'
  ctx.fillRect(0, 0, W, H)

  // A quiet diamond lattice, woven a shade lighter.
  ctx.fillStyle = 'rgba(150, 235, 195, 0.045)'
  const step = 0.44 * u
  for (let j = 0; j * step * 0.5 < H + step; j += 1)
    for (let i = 0; i * step < W + step; i += 1) suit(ctx, 2, (i + (j % 2) / 2) * step, j * step * 0.5, step * 0.2, 0)

  // Lamplight falling off toward the rail.
  ctx.save()
  ctx.scale(1, H / W)
  const pool = ctx.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2)
  pool.addColorStop(0, 'rgba(70, 200, 145, 0.26)')
  pool.addColorStop(0.5, 'rgba(20, 120, 84, 0.1)')
  pool.addColorStop(0.82, 'rgba(0, 26, 18, 0.22)')
  pool.addColorStop(1, 'rgba(0, 12, 8, 0.62)')
  ctx.fillStyle = pool
  ctx.fillRect(0, 0, W, W)
  ctx.restore()

  // The betting line: two fine rules with the four suits running between.
  const oval = (f: number, w: number, style: string) => {
    ctx.strokeStyle = style
    ctx.lineWidth = w * u
    ctx.beginPath()
    ctx.ellipse(W / 2, H / 2, (W / 2) * f, (H / 2) * f, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  const gold = '#dcc48a'
  const rx = (W / 2) * LINE_AT
  const rz = (H / 2) * LINE_AT
  const gap = 0.15 * u
  for (const [d, w] of [[-gap, 0.014], [gap, 0.032]]) {
    ctx.strokeStyle = gold
    ctx.lineWidth = w * u
    ctx.beginPath()
    ctx.ellipse(W / 2, H / 2, rx + d, rz + d, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  // Suits evenly spaced along the oval, each standing on it.
  const samples = 720
  const len = [0]
  const at = (i: number) => [W / 2 + rx * Math.cos((i / samples) * Math.PI * 2), H / 2 + rz * Math.sin((i / samples) * Math.PI * 2)]
  for (let i = 1; i <= samples; i += 1) len.push(len[i - 1] + Math.hypot(at(i)[0] - at(i - 1)[0], at(i)[1] - at(i - 1)[1]))
  const n = 64
  for (let k = 0, i = 0; k < n; k += 1) {
    while (len[i] < (k / n) * len[samples]) i += 1
    const a = (i / samples) * Math.PI * 2
    const [x, y] = at(i)
    ctx.fillStyle = k % 2 ? 'rgba(220, 196, 138, 0.9)' : 'rgba(220, 196, 138, 0.62)'
    suit(ctx, k % 4, x, y, 0.062 * u, Math.atan2(Math.sin(a) * rx, Math.cos(a) * rz) + Math.PI / 2)
  }
  oval(0.885, 0.012, 'rgba(220, 196, 138, 0.45)')

  // The nap: fine fibres every way.
  ctx.lineWidth = 1
  for (let i = 0; i < 42000; i += 1) {
    const x = rand() * W
    const y = rand() * H
    const a = rand() * Math.PI
    const l = 2 + rand() * 5
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(190, 255, 225, 0.045)' : 'rgba(0, 18, 10, 0.075)'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
    ctx.stroke()
  }
  return texture(c)
}

/** Burr walnut under lacquer; tiles along u. */
export function walnutTexture(): THREE.Texture {
  const W = 1024
  const H = 128
  const [c, ctx] = canvas(W, H)
  const rand = seeded(7)
  ctx.fillStyle = '#6b3d20'
  ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 190; i += 1) {
    const y0 = rand() * H
    const amp = 2 + rand() * 9
    const waves = 1 + Math.floor(rand() * 4)
    const phase = rand() * Math.PI * 2
    ctx.strokeStyle = rand() > 0.4 ? `rgba(32, 13, 4, ${0.1 + rand() * 0.25})` : `rgba(222, 150, 88, ${0.06 + rand() * 0.14})`
    ctx.lineWidth = 0.6 + rand() * 2.2
    ctx.beginPath()
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, y0 + Math.sin((x / W) * Math.PI * 2 * waves + phase) * amp + Math.sin((x / W) * Math.PI * 2 * waves * 3 + phase * 2) * amp * 0.25)
    ctx.stroke()
  }
  const t = texture(c)
  t.wrapS = THREE.RepeatWrapping
  return t
}

/** Where the rail's stitch lines run, as fractions of its cross-section (see PokerTable). */
const STITCHES = [0.3, 0.48]

/** The rail's leather: colour, and a height map for its grain, seams and stitches. */
export function leatherTextures(): { map: THREE.Texture; bump: THREE.Texture } {
  const W = 1024
  const H = 256
  const [c, ctx] = canvas(W, H)
  const [b, bx] = canvas(W, H)
  const rand = seeded(11)
  ctx.fillStyle = '#7a4527'
  ctx.fillRect(0, 0, W, H)
  bx.fillStyle = '#808080'
  bx.fillRect(0, 0, W, H)
  // Pebbled grain: soft overlapping cells, wrapped at the ends.
  for (let i = 0; i < 9000; i += 1) {
    const x = rand() * W
    const y = rand() * H
    const r = 1.5 + rand() * 3
    const v = rand()
    for (const dx of [-W, 0, W]) {
      if (x + dx < -8 || x + dx > W + 8) continue
      bx.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.12)'
      bx.beginPath()
      bx.arc(x + dx, y, r, 0, Math.PI * 2)
      bx.fill()
      ctx.fillStyle = v > 0.5 ? 'rgba(255,190,150,0.018)' : 'rgba(0,0,0,0.035)'
      ctx.beginPath()
      ctx.arc(x + dx, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  for (const v of STITCHES) {
    // Canvas textures are flipped on upload: canvas row y is v = 1 - y / H.
    const y = (1 - v) * H
    bx.fillStyle = 'rgba(0,0,0,0.75)'
    bx.fillRect(0, y - 2.5, W, 5)
    ctx.fillStyle = 'rgba(0,0,0,0.3)'
    ctx.fillRect(0, y - 2.5, W, 5)
    for (let x = 0; x < W; x += 16) {
      for (const [k, style] of [[bx, '#ffffff'], [ctx, '#c9a66a']] as const) {
        k.strokeStyle = style
        k.lineCap = 'round'
        k.lineWidth = 2.4
        k.beginPath()
        k.moveTo(x + 2, y + 0.8)
        k.lineTo(x + 11, y - 0.8)
        k.stroke()
      }
    }
  }
  const map = texture(c)
  const bump = texture(b, false)
  for (const t of [map, bump]) t.wrapS = THREE.RepeatWrapping
  return { map, bump }
}

/** Casino carpet: gold-edged fans and medallions on burgundy. Tiles both ways. */
export function carpetTexture(): THREE.Texture {
  const S = 1024
  const [c, ctx] = canvas(S, S)
  const rand = seeded(23)
  ctx.fillStyle = '#2a111c'
  ctx.fillRect(0, 0, S, S)
  const R = S / 4
  // Overlapping scales, row by row, drawn from the far side forward.
  for (let row = -1; row <= 8; row += 1)
    for (let col = -1; col <= 2; col += 1) {
      const x = (col + (row % 2 ? 0.5 : 0) + 0.5) * (S / 2)
      const y = row * (S / 8) + S / 8
      const tone = ((row % 4) + 4) % 4
      for (const [k, fill, line] of [
        [1, ['#331420', '#2d111b', '#361521', '#2f121d'][tone], 'rgba(190, 146, 84, 0.3)'],
        [0.78, ['#3d1725', '#361522', '#3b1723', '#351526'][tone], 'rgba(190, 146, 84, 0.12)'],
        [0.54, ['#2a2030', '#421a27', '#2c2130', '#441b28'][tone], 'rgba(190, 146, 84, 0.2)'],
        [0.28, ['#4a1d2a', '#2a2030', '#4a1d2a', '#2a2030'][tone], 'rgba(204, 160, 92, 0.26)'],
      ] as const) {
        ctx.beginPath()
        ctx.arc(x, y, R * k, Math.PI, 0)
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
        ctx.strokeStyle = line
        ctx.lineWidth = 3.5
        ctx.stroke()
      }
      // Ribs of the fan.
      ctx.strokeStyle = 'rgba(196, 148, 74, 0.2)'
      ctx.lineWidth = 2.5
      for (let i = 1; i < 9; i += 1) {
        const a = Math.PI + (i / 9) * Math.PI
        ctx.beginPath()
        ctx.moveTo(x + Math.cos(a) * R * 0.54, y + Math.sin(a) * R * 0.54)
        ctx.lineTo(x + Math.cos(a) * R * 0.98, y + Math.sin(a) * R * 0.98)
        ctx.stroke()
      }
    }
  for (let i = 0; i < 26000; i += 1) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 210, 170, 0.035)' : 'rgba(0, 0, 0, 0.12)'
    ctx.fillRect(rand() * S, rand() * S, 2, 3)
  }
  const t = texture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(34, 34)
  return t
}
