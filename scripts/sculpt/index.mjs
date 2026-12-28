#!/usr/bin/env node
/**
 * Sculpts the people round the table into src/three/models.
 *   node scripts/sculpt/index.mjs            everything, several at a time
 *   node scripts/sculpt/index.mjs polo chair just those
 */
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CAST, buildPlayer } from './people.mjs'
import { buildChair, buildDealer, buildSeated, buildWalker } from './room.mjs'
import { bake } from './bake.mjs'
import { pack } from './pack.mjs'

const OUT = fileURLToPath(new URL('../../src/three/models/', import.meta.url))
const jobs = Object.fromEntries(CAST.map((p) => [p.name, () => {
  const { layers, joints } = buildPlayer(p)
  return pack(bake(layers), { joints })
}]))

jobs.chair = () => pack(bake(buildChair()))
jobs.guestA = () => pack(bake(buildSeated(false)))
jobs.guestB = () => pack(bake(buildSeated(true)))
jobs.dealer = () => pack(bake(buildDealer()))
// Each part is modelled at its own joint, so they are shaded one at a time:
// together, they would all shade each other.
jobs.walker = () => pack(buildWalker().flatMap((part) => bake([part])))

const wanted = process.argv.slice(2)
if (wanted.length === 1) {
  const [name] = wanted
  mkdirSync(OUT, { recursive: true })
  const file = jobs[name]()
  writeFileSync(`${OUT}${name}.bin`, file)
  console.log(`${name}: ${(file.length / 1024).toFixed(0)} KB`)
} else {
  const queue = wanted.length ? wanted : Object.keys(jobs)
  const next = () => {
    const name = queue.shift()
    if (name) spawn(process.execPath, [fileURLToPath(import.meta.url), name], { stdio: 'inherit' }).on('exit', (code) => {
      if (code) process.exitCode = code
      next()
    })
  }
  for (let i = 0; i < 5; i += 1) next()
}
