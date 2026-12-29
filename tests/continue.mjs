// Exercise the save through actual UI controls, close the tab, then reopen it.
import assert from 'node:assert/strict'
import { launch } from './engine.js'
import { plan } from './pilot.js'
const url = process.argv[2] || 'http://localhost:4173/'
const browser = await launch()
try {
  const context = await browser.newContext({ viewport: { width: 780, height: 440 }, deviceScaleFactor: 0.8 })
  await context.addInitScript(() => {
    if (!localStorage.getItem('flop-v1'))
      localStorage.setItem('flop-v1', JSON.stringify({ quality: 'eco', reduced: true }))
    let clock = 0,
      id = 0
    const jobs = new Map()
    window.requestAnimationFrame = (fn) => {
      jobs.set(++id, fn)
      return id
    }
    window.cancelAnimationFrame = (id) => jobs.delete(id)
    window.advance = (n) => {
      for (let i = 0; i < n; i++) {
        const frame = [...jobs.values()]
        jobs.clear()
        clock += 50
        for (const fn of frame) fn(clock)
      }
    }
  })
  const errors = []
  async function open() {
    const p = await context.newPage()
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error' || /GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())) errors.push(m.text())
    })
    await p.goto(url, { timeout: 90000 })
    await p.waitForFunction(() => document.body.dataset.mode === 'home', null, {
      polling: 100,
      timeout: 60000,
    })
    await p.evaluate(() => window.advance(1))
    return p
  }
  let page = await open()
  const step = (n) => page.evaluate((n) => window.advance(n), n)
  const press = (sel) =>
    page.evaluate((s) => {
      const element = document.querySelector(s)
      if (!element?.checkVisibility({ visibilityProperty: true }) || element.disabled)
        throw new Error('Unavailable ' + s)
      element.click()
    }, sel)
  await press('#start')
  await press('#go')
  for (const shot of plan(0).slice(0, 4)) {
    await step(shot.wait)
    await page.mouse.move(390, 221)
    await page.mouse.down()
    await page.mouse.move(Math.round(390 + shot.angle * 257.4), 221)
    await step(shot.duration)
    await page.mouse.up()
    await step(shot.flight)
  }
  await press('#pause')
  const time = await page.textContent('#timer')
  assert.match(await page.textContent('#panel'), /Saved at Sink 1/)
  await press('#quit')
  assert.match(await page.textContent('#collection'), /01/)
  await page.close()
  page = await open()
  assert.equal(await page.textContent('#start'), 'Continue')
  await press('#start')
  assert.match(await page.textContent('#panel'), /Sink 1/)
  await page.keyboard.press('Enter')
  assert.equal(await page.textContent('#timer'), time)
  assert.equal(await page.locator('#coins .got').count(), 1)
  await step(1)
  assert.match(await page.textContent('#message'), /Back in business/)
  await page.keyboard.press('Escape')
  await press('#restart')
  assert.equal(await page.textContent('#timer'), '0:00.0')
  await press('#pause')
  await press('#quit')
  assert.equal(await page.textContent('#start'), 'New game')
  assert.match(await page.textContent('#collection'), /01/)
  assert.deepEqual(errors, [])
  console.log('Checkpoint, medal count, tab reopen, timer and restart passed')
} finally {
  await browser.close()
}
