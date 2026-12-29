import { test } from 'node:test'
import assert from 'node:assert/strict'
import { game } from '../src/sim.js'
import {
  readSave,
  capture,
  resume,
  finish,
  bank,
  medalCount,
  saveLabel,
  nextChapter,
} from '../src/progress.js'

test('resume a run after a reload at the last sink, with loot and elapsed time intact', () => {
  const g = game(0),
    data = readSave()
  Object.assign(g, { checkpoint: 4, furthest: 6, stand: 6, t: 19.4, jumps: 8, damage: 200, falls: 2 })
  g.tokens.add(2)
  g.tokens.add(6)
  g.broken.add(1)
  bank(data, g)
  capture(data, g)
  const loaded = readSave(JSON.stringify(data)),
    fresh = game(0)
  assert.equal(saveLabel(loaded, 0), 'Sink 1')
  assert.equal(medalCount(loaded), 2)
  assert.equal(resume(loaded, fresh), true)
  assert.equal(fresh.stand, 4)
  assert.equal(fresh.s, 30)
  assert.equal(fresh.t, 19.4)
  assert.deepEqual([...fresh.tokens], [2, 6])
  assert.equal(fresh.damage, 200)
  assert.equal(fresh.falls, 2)
  assert.equal(fresh.jumps, 8)
  assert.equal(fresh.broken.has(1), true)
  finish(loaded, fresh)
  assert.equal(loaded.runs[0], null)
  assert.equal(nextChapter(loaded), 1)
})

test('record the union of unique medals across runs and retain the best time', () => {
  const data = readSave()
  for (const [t, ids] of [
    [40, [6, 11]],
    [47, [2, 6]],
    [35, [2]],
  ]) {
    const g = game(0)
    Object.assign(g, { t, tokens: new Set(ids) })
    finish(data, g)
  }
  assert.equal(medalCount(data), 3)
  assert.deepEqual(data.records[0], { time: 35, gold: 3 })
  assert.equal(readSave(JSON.stringify(data)).records[0].gold, 3)
})

test('preserve existing scores, ignore invalid data and handle unavailable storage', () => {
  const old = readSave('{"unlocked":1,"records":[{"time":29.75,"gold":3}],"quality":"native","skin":1}')
  assert.equal(old.skin, 1)
  assert.equal(old.quality, 'native')
  assert.equal(medalCount(old), 3)
  assert.equal(nextChapter(old), 1)
  assert.equal(readSave('not a save').unlocked, 0)
  const dirty = readSave(
    '{"unlocked":-4,"quality":"<b>BAD</b>","records":"wrong","runs":[{"checkpoint":555}],"skin":8,"music":-1}',
  )
  assert.equal(dirty.quality, 'high')
  assert.equal(dirty.skin, 0)
  assert.equal(dirty.runs[0], null)
  assert.equal(dirty.music >= 0, true)
  assert.equal(nextChapter(dirty), 0)
})

test('only retain a checkpoint in the chosen chapter and carry no stale inputs', () => {
  const data = readSave()
  data.unlocked = 3
  const g = game(2)
  Object.assign(g, { jumps: 3, checkpoint: 5, furthest: 7, holding: true, aim: 0.6 })
  capture(data, g)
  const after = readSave(JSON.stringify(data))
  assert.equal(nextChapter(after), 2)
  assert.equal(resume(after, game(1)), false)
  const again = game(2)
  assert.equal(resume(after, again), true)
  assert.equal(again.holding, false)
  assert.equal(again.aim, 0)
  assert.equal(again.stand, 5)
})
