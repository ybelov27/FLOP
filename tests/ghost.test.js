import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTape, readTape } from '../src/ghost.js'
import { game, hold, release, tick, restore, step } from '../src/sim.js'
import { plan } from './pilot.js'

function advance(g, tape, n, poses) {
  for (let i = 0; i < n && !g.won; i++) {
    tick(g)
    tape.sample(g)
    poses?.push([g.t, g.x, g.y, g.s])
    g.events.length = 0
  }
}

test('the ghost follows every chapter to the exact finish after a storage round trip', () => {
  for (let i = 0; i < 3; i++) {
    const g = game(i),
      tape = createTape(),
      poses = []
    for (const shot of plan(i)) {
      advance(g, tape, shot.wait * 6, poses)
      hold(g)
      g.aim = shot.angle
      advance(g, tape, shot.duration * 6, poses)
      release(g)
      advance(g, tape, shot.flight * 6, poses)
    }
    assert.ok(g.won)
    const replay = readTape(JSON.parse(JSON.stringify(tape.finish(g))))
    assert.equal(replay.duration, g.t)
    assert.equal(replay.at(0).s, 0)
    assert.equal(replay.at(-step), null)
    assert.equal(replay.at(g.t + step), null)
    assert.equal(replay.at(NaN), null)
    for (const [t, x, y, s] of poses) {
      const p = replay.at(t)
      assert.ok(p, 'the ghost must remain visible during an uninterrupted jump')
      assert.ok(Math.hypot(x - p.x, y - p.y, s - p.s) < 0.06, 'large playback error at ' + t)
      assert.ok([p.yaw, p.pitch, p.roll].every(Number.isFinite))
    }
  }
})

test('the ghost never flies backwards through a checkpoint reset', () => {
  const g = game(),
    tape = createTape()
  hold(g)
  advance(g, tape, 75)
  release(g)
  advance(g, tape, 55)
  const before = g.t
  restore(g)
  g.falls++
  advance(g, tape, 25)
  const replay = readTape(tape.finish(g))
  assert.ok(replay.at(before).s > 2)
  assert.equal(replay.at(before + step / 2), null)
  assert.equal(replay.at(before + 2 * step).s, 0)
})

test('the ghost vanishes for every tick of the respawn delay', () => {
  const g = game(),
    tape = createTape(),
    samples = []
  g.aim = 1.48
  hold(g)
  advance(g, tape, 107)
  release(g)
  for (let i = 0; i < 260; i++) {
    advance(g, tape, 1)
    samples.push([g.t, g.respawn > 0])
  }
  assert.equal(g.falls, 1)
  const replay = readTape(tape.finish(g))
  for (const [t, hidden] of samples) assert.equal(replay.at(t) === null, hidden)
})

test('angles interpolate across the short arc when heading wraps', () => {
  const replay = readTape({
    version: 1,
    duration: 10 * step,
    frames: [
      [0, 0, 0, 0, 312, 0, -311],
      [10, 0, 0, 0, -312, 0, 311],
    ],
  })
  const p = replay.at(5 * step)
  assert.ok(Math.abs(Math.abs(p.yaw) - Math.PI) < 0.01)
  assert.ok(Math.abs(Math.abs(p.roll) - Math.PI) < 0.01)
})

test('a two-minute run stays below 60 KB, and very long or resumed runs are discarded', () => {
  const g = game(),
    tape = createTape()
  hold(g)
  advance(g, tape, 120 / step)
  const track = tape.finish(g)
  assert.ok(readTape(track))
  assert.ok(JSON.stringify(track).length < 60000)
  const resumed = createTape()
  resumed.sample(g)
  assert.equal(resumed.finish(g), null)
  advance(g, tape, 241 / step)
  assert.equal(tape.finish(g), null)
})

test('invalid times, frames, warps, and malformed saves do not enter playback', () => {
  const raw = {
    version: 1,
    duration: step,
    frames: [
      [0, 0, 0, 0, 0, 0, 0],
      [1, 0, 0, 0, 0, 0, 0],
    ],
  }
  const bad = [
    null,
    42,
    {},
    [],
    { ...raw, frames: [[0], [1]] },
    { ...raw, version: 2 },
    { ...raw, duration: Infinity },
    { ...raw, frames: [null, []] },
    { ...raw, frames: [...raw.frames, raw.frames[1]] },
    { ...raw, frames: [raw.frames[0], [1, 0, 0, NaN, 0, 0, 0]] },
    { ...raw, frames: [raw.frames[0], [1, 0, 0, 5000, 0, 0, 0]] },
  ]
  for (const item of bad) assert.equal(readTape(item), null)
  const g = game(),
    tape = createTape()
  advance(g, tape, 5)
  g.x = Infinity
  tape.sample(g)
  assert.equal(tape.finish(g), null)
})

test('Gordon lies on his shallower flank and rolls through a full tail flick', () => {
  const g = game(),
    tape = createTape(1)
  advance(g, tape, 12)
  hold(g)
  advance(g, tape, 58)
  release(g)
  advance(g, tape, 24)
  hold(g)
  const flip = g.t
  advance(g, tape, 71)
  const replay = readTape(tape.finish(g))
  assert.equal(replay.at(0).roll, 0.73)
  assert.equal(replay.at(0.08).roll, 0.73)
  assert.ok(Math.abs(replay.at(flip + 0.215).roll) > 2.75)
  assert.ok(Math.abs(replay.at(flip + 0.45).roll) < 0.15)
})
