import { test } from 'node:test'
import assert from 'node:assert/strict'
import { game, tick, predict, hold, release, restore, step, px, gravity } from '../src/sim.js'
import { chapters } from '../src/story.js'

for (const [i, ch] of chapters.entries()) {
  test(ch.title + ' can be cleared with all medals, without skipping or teleporting', () => {
    const g = game(i)
    for (const p of g.pads.slice(1)) {
      // Plan only with the controls. Wait for a hazard if necessary.
      let ok = false
      for (let wait = 0; wait < 30 && !ok; wait++) {
        const tmp = structuredClone(g)
        hold(tmp)
        for (let n = 0; n < 8; n++) {
          const q = tmp.charge / 0.98
          const spring = g.pads[g.stand].boost
          const vy = (8.6 + 3.15 * q) * (spring ? 1.12 : 1)
          const dt = (vy + Math.sqrt(vy * vy + 2 * gravity * (tmp.y - p.y))) / gravity
          const x = px(p, tmp.t + dt) - tmp.x
          tmp.aim = Math.atan2(x, p.s - tmp.s)
          const dist = Math.hypot(x, p.s - tmp.s)
          tmp.charge =
            0.98 *
            Math.max(0, Math.min(1, ((dist * 2 * vy) / gravity / dt / (spring ? 1.34 : 1) - 2.45) / 7.7))
        }
        const pred = predict(tmp)
        assert.equal(pred.pad?.i, p.i)
        release(tmp)
        while (tmp.stand < 0 && !tmp.respawn) tick(tmp)
        if (tmp.stand === p.i && !tmp.bumped) {
          const [x, y, s] = pred.at(pred.end)
          assert.ok(Math.hypot(tmp.x - x, tmp.y - y, tmp.s - s) < 0.15)
          Object.assign(g, tmp)
          ok = true
        } else for (let k = 0; k < 12; k++) tick(g)
      }
      assert.ok(ok, 'cannot reach ' + p.i)
    }
    assert.equal(g.won, true)
    assert.equal(g.tokens.size, 3)
    assert.ok(g.damage > 0)
  })
}
test('a fall resets to last sink with loot intact', () => {
  const g = game()
  g.checkpoint = 4
  g.tokens.add(2)
  restore(g)
  g.aim = 1.48
  hold(g)
  g.charge = 0.92
  release(g)
  for (let n = 0; n < 3 / step; n++) tick(g)
  assert.equal(g.falls, 1)
  assert.equal(g.stand, 4)
  assert.equal(g.tokens.size, 1)
})
test('no second tail flick until landing', () => {
  const g = game()
  hold(g)
  release(g)
  for (let i = 0; i < 38; i++) tick(g)
  hold(g)
  tick(g)
  hold(g)
  assert.equal(g.events.filter((e) => e.type === 'tail').length, 1)
})
test('every green release agrees with the discrete flight and avoids active hazards', () => {
  let total = 0,
    green = 0,
    warnings = 0
  for (let chapter = 0; chapter < 3; chapter++) {
    const state = game(chapter)
    for (const p of state.pads.slice(0, -1)) {
      for (let n = 0; n < 60; n++) {
        const g = game(chapter)
        g.stand = p.i
        g.furthest = p.i
        g.t = n * 0.36
        g.x = px(p, g.t)
        g.y = p.y
        g.s = p.s
        const next = state.pads[p.i + 1]
        hold(g)
        g.charge = ((n % 17) / 17) * 0.98
        g.aim = Math.atan2(next.x - g.x, next.s - g.s) + Math.sin(n * 8.29) * 0.3
        const result = predict(g)
        release(g)
        while (g.stand < 0 && !g.respawn) tick(g)
        total++
        if (result.safe) {
          green++
          assert.equal(g.bumped, false)
          assert.equal(g.stand, result.pad.i)
        }
        if (result.threat) {
          warnings++
          assert.ok(g.bumped)
        }
        assert.equal(result.safe, !!(!g.bumped && g.stand >= 0 && g.stand !== p.i))
      }
    }
  }
  assert.equal(total, 2460)
  assert.ok(green > 650)
  assert.ok(warnings > 30)
})

test('guided aim leads every next platform, including every moving raft', async () => {
  const { leadAngle, guidance } = await import('../src/sim.js')
  let shots = 0
  for (const i of chapters.keys()) {
    const g = game(i)
    for (const p of g.pads.slice(0, -1)) {
      const next = g.pads[p.i + 1]
      let safe = false
      for (let k = 0; k < 12 && !safe; k++) {
        Object.assign(g, { x: px(p, k * 0.25), s: p.s, y: p.y, t: k * 0.25, stand: p.i, furthest: p.i })
        for (let q = 0; q <= 100; q++) {
          g.charge = q * 0.0098
          g.aim = leadAngle(g)
          const pred = predict(g)
          assert.equal(guidance(g, pred) === 'Release', pred.safe)
          if (pred.safe && pred.pad.i === next.i) {
            safe = true
            shots++
            break
          }
        }
      }
      assert.ok(safe, 'no safe shot at ' + i + '/' + p.i)
    }
  }
  assert.equal(shots, 41)
})

test('a cleared hazard cannot silently reappear during takeoff', () => {
  for (const chapter of chapters.keys()) {
    const sample = game(chapter)
    for (const p of sample.pads.filter((p) => ['knife', 'gull', 'melon'].includes(p.event))) {
      for (let n = 0; n <= 20; n++) {
        const g = game(chapter)
        Object.assign(g, { stand: p.i, furthest: p.i, s: p.s, x: p.x, y: p.y, t: n / 10 })
        hold(g)
        g.charge = 0.58
        assert.notEqual(predict(g).threat?.i, p.i)
        release(g)
        for (let k = 0; k < 48; k++) tick(g)
        assert.equal(
          g.events.find((e) => e.type === 'hit' && e.p.i === p.i),
          undefined,
        )
      }
    }
  }
})

test('held aim has a short grace window but a new direction steers instantly', () => {
  const g = game()
  hold(g)
  g.charge = 0.54
  release(g, 1)
  for (let i = 0; i < 11; i++) tick(g, 1)
  assert.equal(g.vx, 0)
  tick(g, 0)
  tick(g, 1)
  assert.ok(g.vx > 0)
  const h = game()
  hold(h)
  release(h, 1)
  tick(h, -1)
  assert.ok(h.vx < 0)
})
