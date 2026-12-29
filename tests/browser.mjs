// Run against a served production build, using Chrome or WebKit.
// Drive only DOM controls and clock. No game-state hooks or test modes.
import assert from 'node:assert/strict'
import { checkPictures, titleCheck } from './artwork.js'
import { launch } from './engine.js'
import { plan } from './pilot.js'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const offline = process.argv[2] === '--offline'
const url = offline
  ? pathToFileURL(resolve('outputs/FLOP.html')).href
  : process.argv[2] || 'http://localhost:4173/'
const browser = await launch()
try {
  const page = await browser.newPage({ viewport: { width: 780, height: 440 }, deviceScaleFactor: 0.7 })
  const checkTitle = titleCheck(page, false)
  const errors = []
  if (offline) {
    await page.context().setOffline(true)
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push('Network request in offline edition ' + r.url())
    })
    page.on('console', (m) => {
      if (/Audio unavailable/.test(m.text())) errors.push(m.text())
    })
  }
  page.on('pageerror', (e) => console.error(e.stack) || errors.push(e.stack))
  page.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())) {
      console.error(m.text())
      errors.push(m.text())
    }
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  await page.addInitScript(() => {
    localStorage.setItem('flop-v1', JSON.stringify({ quality: 'eco', reduced: true }))
    let time = 0,
      id = 1
    const jobs = new Map()
    window.requestAnimationFrame = (fn) => {
      jobs.set(++id, fn)
      return id
    }
    window.cancelAnimationFrame = (id) => jobs.delete(id)
    window.advance = (count) => {
      for (let i = 0; i < count; i++) {
        const frame = [...jobs.values()]
        jobs.clear()
        time += 50
        for (const fn of frame) fn(time)
      }
    }
  })
  await page.goto(url, { timeout: 90000 })
  const press = (sel) =>
    page.evaluate((selector) => {
      const el = document.querySelector(selector)
      if (el.disabled || el.getClientRects().length === 0) throw new Error('Unavailable ' + el.id)
      el.click()
    }, sel)
  const mode = () => page.evaluate(() => document.body.dataset.mode)
  const step = (count) => page.evaluate((n) => window.advance(n), count)
  async function complete(chapter) {
    const shots = plan(chapter)
    for (const [i, shot] of shots.entries()) {
      await step(shot.wait)
      await page.mouse.move(390, 221)
      await page.mouse.down()
      await page.mouse.move(Math.round(390 + shot.angle * 257.4), 221)
      await step(shot.duration)
      assert.equal(await page.textContent('#range'), 'Release', 'bad aim at ' + chapter + '/' + i)
      await page.mouse.up()
      await step(shot.flight)
      if (chapter === 0 && i === 1) assert.match(await page.textContent('#callout'), /Medal 1 \/ 3 · Perfect/)
      console.log('Cleared', chapter + 1, i + 1)
    }
    assert.equal(await mode(), 'movie')
  }
  await page.waitForFunction(() => document.body.dataset.mode === 'home', null, {
    polling: 100,
    timeout: 60000,
  })
  console.log(await mode())
  await step(1)
  await press('#help')
  await press('#ok')
  await press('#chapters')
  await checkPictures(page, '.landscape', 3)
  assert.equal(await page.locator('#level1').isDisabled(), true)
  await press('#level0')
  for (let chapter = 0; chapter < 3; chapter++) {
    assert.equal(await mode(), 'intro')
    console.log(await mode())
    await step(1)
    await press('#go')
    assert.equal(await mode(), 'play')
    await page.keyboard.press('Escape')
    await press('#controls')
    await press('#ok')
    await press('#pauseOptions')
    assert.equal(await page.getAttribute('body', 'data-panel'), 'settings')
    await press('#ok')
    assert.equal(await page.getAttribute('body', 'data-panel'), 'pause')
    await press('#resume')
    await complete(chapter)
    await press('#skip')
    assert.equal(await mode(), 'end')
    await press('#next')
  }
  assert.equal(await mode(), 'home')
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('flop-v1')))
  assert.equal(save.unlocked, 3)
  assert.deepEqual(
    save.records.map((r) => r.gold),
    [3, 3, 3],
  )
  await press('#wardrobe')
  await checkPictures(page, '.portrait', 3)
  await press('#skin1')
  await checkTitle('gordon')
  console.log(await mode())
  await step(1)
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('flop-v1')).skin), 1)
  await press('#skin2')
  await step(2)
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('flop-v1')).skin), 2)
  await press('#done')
  await checkTitle('sumi')
  await press('#start')
  assert.match(await page.textContent('#panel'), /Sumi grew up/)
  await press('#race')
  await step(27)
  assert.match(await page.textContent('#ghostTimer'), /Ghost/)
  if (process.env.CAPTURE) await page.screenshot({ path: '.cache/ghost.jpg', quality: 95 })
  // Restart the race with an identical sequence of inputs. All three fish
  // use the same physics, so the finish line and ghost should coincide.
  await page.keyboard.press('Escape')
  await press('#restart')
  await complete(0)
  await press('#skip')
  assert.match(await page.textContent('#panel'), /GhostTie/)
  assert.deepEqual(errors, [])
  console.log('Campaign passed', save.records)
} finally {
  await browser.close()
}
