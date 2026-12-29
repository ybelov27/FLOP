// Browser touchscreen events in a clean, phone-sized profile. The browser
// exposes only the animation clock. No save state or unlocks are injected.
import assert from 'node:assert/strict'
import { titleCheck } from './artwork.js'
import { launch, isWebkit } from './engine.js'
import { game, hold, tick, leadAngle, predict, release, px } from '../src/sim.js'

const url = process.argv[2] || 'http://localhost:4173/'
const frames = (g, n) => {
  for (let i = 0; i < n * 6; i++) tick(g)
}

// Pick only wait and hold durations. The real game handles assisted aim, moving
// platforms, collisions and scoring independently of this offline planner.
function plan(chapter) {
  const g = game(chapter)
  const shots = []
  for (const pad of g.pads.slice(1)) {
    let best
    for (let wait = 0; wait <= 42; wait += 3) {
      const probe = structuredClone(g)
      frames(probe, wait)
      hold(probe)
      for (let duration = 1; duration <= 20; duration++) {
        frames(probe, 1)
        probe.aim = leadAngle(probe)
        const prediction = predict(probe)
        if (!prediction.safe || prediction.pad.i !== pad.i) continue
        const [x, , s] = prediction.at(prediction.end)
        const score = Math.hypot(x - px(pad, probe.t + prediction.end), s - pad.s) + 0.01 * wait
        if (!best || score < best.score)
          best = { wait, duration, flight: Math.ceil(prediction.end / 0.05) + 1, score }
      }
      if (best?.score < 0.3) break
    }
    assert.ok(best, 'No assisted shot at ' + chapter + '/' + pad.i)
    frames(g, best.wait)
    hold(g)
    frames(g, best.duration)
    g.aim = leadAngle(g)
    release(g)
    frames(g, best.flight)
    assert.equal(g.stand, pad.i)
    shots.push(best)
    g.events.length = 0
  }
  assert.equal(g.tokens.size, 3)
  return shots
}

const browser = await launch()
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  const checkTitle = titleCheck(page, true)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  await page.addInitScript(() => {
    let clock = 0,
      id = 0
    const jobs = new Map()
    window.requestAnimationFrame = (fn) => {
      jobs.set(++id, fn)
      return id
    }
    window.cancelAnimationFrame = (key) => jobs.delete(key)
    window.advance = (n) => {
      for (let i = 0; i < n; i++) {
        const frame = [...jobs.values()]
        jobs.clear()
        clock += 50
        for (const fn of frame) fn(clock)
      }
    }
  })
  const session = isWebkit ? null : await page.context().newCDPSession(page)
  const touch = (type, x = 195) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchStart' || type === 'touchMove' ? [{ x, y: 450, id: 1 }] : [],
    })
  const step = (n) => page.evaluate((count) => window.advance(count), n)
  const mode = () => page.getAttribute('body', 'data-mode')
  const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('flop-v1')))
  const tap = async (selector) => {
    const [x, y] = await page.evaluate((selector) => {
      const el = document.querySelector(selector)
      const box = el?.getBoundingClientRect()
      const x = box?.x + box?.width / 2,
        y = box?.y + box?.height / 2
      if (!el || el.disabled || !el.contains(document.elementFromPoint(x, y)))
        throw new Error('Unreachable touch control ' + selector)
      return [x, y]
    }, selector)
    await page.touchscreen.tap(x, y)
  }

  await page.goto(url, { timeout: 90000 })
  await page.waitForFunction(() => document.body.dataset.mode === 'home', null, {
    polling: 100,
    timeout: 60000,
  })
  await step(1)
  assert.equal(await save(), null)
  await tap('#options')
  assert.equal(await page.textContent('#assist b'), 'On')
  await tap('#ok')
  await tap('#chapters')
  assert.equal(await page.locator('#level1').isDisabled(), true)
  assert.equal(await page.locator('#level2').isDisabled(), true)
  await tap('#level0')
  let jumps = 0
  for (let chapter = 0; chapter < 3; chapter++) {
    assert.equal(await mode(), 'intro')
    await step(1)
    await tap('#go')
    assert.equal(await mode(), 'play')
    if (!chapter && isWebkit) {
      // Playwright exposes taps on WebKit. Advance the animation clock
      // between native touch-down and touch-up for a timed hold.
      await page.evaluate(() => {
        document.getElementById('game').addEventListener('pointerdown', (e) => {
          window.advance(window.heldFrames)
          window.pointerKind = e.pointerType
        })
      })
    }
    if (!chapter && !isWebkit) {
      await touch('touchStart')
      await step(11)
      assert.equal(await page.textContent('#range'), 'Release')
      await touch('touchMove', 323)
      await step(1)
      assert.notEqual(await page.textContent('#range'), 'Release')
      await touch('touchCancel')
      await step(1)
      assert.equal(await page.isVisible('#meter'), false)
      assert.match(await page.textContent('#tutorial'), /Hold anywhere/)
      await touch('touchStart')
      await step(8)
      await touch('touchEnd')
      await step(6)
      await page.touchscreen.tap(195, 450)
      await step(1)
      assert.equal(await page.textContent('#callout'), 'Tail flick!')
      await tap('#pause')
      await tap('#restart')
      assert.equal(await page.textContent('#timer'), '0:00.0')
      console.log('Swipe, touch cancel, midair tap and restart passed')
    }
    for (const [i, shot] of plan(chapter).entries()) {
      if (shot.wait) await step(shot.wait)
      if (isWebkit) {
        await page.evaluate((n) => (window.heldFrames = n), shot.duration)
        await page.touchscreen.tap(195, 450)
        assert.equal(await page.evaluate(() => window.pointerKind), 'touch')
      } else {
        await touch('touchStart')
        await step(shot.duration)
      }
      assert.equal(await page.textContent('#range'), 'Release', 'Bad aim at ' + chapter + '/' + i)
      if (!isWebkit) await touch('touchEnd')
      await step(shot.flight)
      jumps++
    }
    assert.equal(await mode(), 'movie')
    await tap('#skip')
    assert.equal(await mode(), 'end')
    const state = await save()
    assert.equal(state.unlocked, chapter + 1)
    assert.equal(state.records[chapter].gold, 3)
    assert.equal(state.medals[chapter].length, 3)
    assert.equal(state.runs[chapter], null)
    console.log('Touch chapter', chapter + 1, state.records[chapter])
    await tap('#next')
  }
  assert.equal(await mode(), 'home')
  assert.equal(jumps, 41)
  await tap('#wardrobe')
  for (const i of [1, 2]) {
    await tap('#skin' + i)
    await step(1)
    assert.equal((await save()).skin, i)
    await checkTitle(i === 1 ? 'gordon' : 'sumi')
  }
  assert.deepEqual(errors, [])
  console.log('Touch campaign passed with all nine medals and both fish unlocked')
} finally {
  await browser.close()
}
