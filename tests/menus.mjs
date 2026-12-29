// Exercise the presentation through native browser controls without importing
// game state. A visual selection and keyboard focus must remain in sync.
import assert from 'node:assert/strict'
import { launch, isWebkit } from './engine.js'

const url = process.argv[2] || 'http://localhost:4173/'
const browser = await launch()
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url, { timeout: 90000 })
  await page.waitForSelector('#splash', { state: 'hidden', timeout: 60000 })
  const key = (code) => page.keyboard.press(code)
  const active = async (id) => assert.equal(await page.evaluate(() => document.activeElement?.id), id)
  const mode = async (name) => assert.equal(await page.getAttribute('body', 'data-panel'), name)
  const text = (selector) => page.textContent(selector)
  const focus = async (code, id) => {
    await key(code)
    await active(id)
  }
  await focus('Tab', 'start')
  await focus('ArrowDown', 'chapters')
  await focus('Enter', 'level0')
  await mode('chapters')
  await focus('ArrowRight', 'level0') // Locked scenes do not take focus.
  await focus('Escape', 'chapters')
  await focus('ArrowDown', 'wardrobe')
  await focus('Enter', 'skin0')
  await focus('ArrowDown', 'skin1')
  assert.equal(await text('.fish-caption b'), 'Gordon')
  assert.equal(await page.getAttribute('#skin0', 'aria-pressed'), 'true')
  await focus('Enter', 'skin1')
  assert.equal(await text('.fish-caption small'), 'Preview')
  assert.equal(await page.getAttribute('#skin0', 'aria-pressed'), 'true')
  assert.equal(await page.getAttribute('#skin1', 'aria-pressed'), 'false')
  await focus('Escape', 'wardrobe')
  await focus('ArrowDown', 'options')
  await focus('Enter', 'quality')
  const initial = await text('#quality em')
  await focus('ArrowRight', 'quality')
  assert.notEqual(await text('#quality em'), initial)
  await focus('ArrowLeft', 'quality')
  assert.equal(await text('#quality em'), initial)
  await focus('Enter', 'quality')
  await focus('ArrowDown', 'stats')
  await focus('Enter', 'stats')
  assert.equal(await page.getAttribute('#stats', 'aria-pressed'), 'true')
  await focus('ArrowDown', 'assist')
  await focus('ArrowDown', 'motion')
  await focus('ArrowDown', 'soundToggle')
  await focus('ArrowDown', 'music')
  const old = await page.inputValue('#music')
  await focus('ArrowLeft', 'music')
  assert.ok(Number(await text('output[for="music"]')) < Number(old))
  await focus('ArrowDown', 'effects')
  await focus('Tab', 'ok')
  await focus('Tab', 'close')
  await focus('Shift+Tab', 'ok')
  await focus('Enter', 'options')
  await mode('')
  if (!isWebkit && (await page.isVisible('#fullscreen'))) {
    await key('f')
    await page.waitForFunction(() => document.fullscreenElement === document.documentElement)
    await key('f')
    await page.waitForFunction(() => !document.fullscreenElement)
  }
  await focus('ArrowUp', 'wardrobe')
  await focus('ArrowUp', 'chapters')
  await focus('ArrowUp', 'start')
  await focus('Enter', 'go')
  await focus('Enter', 'game')
  await key('Tab')
  await mode('')
  await focus('Escape', 'resume')
  await focus('ArrowDown', 'photoMode')
  await key('Enter')
  await mode('photo')
  await focus('Escape', 'photoMode')
  await focus('ArrowDown', 'restart')
  await focus('ArrowDown', 'controls')
  await focus('Enter', 'ok')
  await focus('Escape', 'controls')
  await focus('Escape', 'game')
  await mode('')
  await key('m')
  assert.equal(await page.getAttribute('#audio', 'aria-label'), 'Enable sound')
  await page.close()
  console.log('Keyboard selection, preview, focus return, sliders and mute passed')

  // Pointer hover cannot silently change the default command on a touchscreen.
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  })
  mobile.on('pageerror', (error) => errors.push(error.message))
  await mobile.goto(url, { timeout: 90000 })
  await mobile.waitForSelector('#splash', { state: 'hidden', timeout: 60000 })
  // A CSS optimization used to put the dark desktop gradient over a fish's
  // face on phones. The portrait design leaves the centre of the board clear.
  await mobile.tap('#wardrobe')
  const shading = () => mobile.locator('#scrim').evaluate((el) => getComputedStyle(el).backgroundImage)
  assert.match(await shading(), /^radial-gradient/, 'Portrait locker lighting')
  await mobile.setViewportSize({ width: 844, height: 390 })
  assert.match(await shading(), /^linear-gradient/, 'Landscape locker lighting')
  await mobile.setViewportSize({ width: 390, height: 844 })
  assert.match(await shading(), /^radial-gradient/, 'Portrait lighting restored after rotation')
  await mobile.tap('#done')
  for (const id of ['start', 'go', 'pause']) await mobile.tap('#' + id)
  const selected = () =>
    mobile.evaluate(() =>
      [...document.querySelectorAll('#panel .stack button')]
        .filter((el) => getComputedStyle(el, '::before').opacity === '1')
        .map((el) => el.id),
    )
  assert.deepEqual(await selected(), ['resume'])
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [540, 600],
    [768, 1024],
    [390, 844],
  ]) {
    await mobile.setViewportSize({ width, height })
    await mobile.evaluate(() => document.fonts.ready)
    const limits = await mobile.evaluate(() => {
      const buttons = [...document.querySelectorAll('#panel button')]
      return buttons
        .filter((el) => {
          const r = el.getBoundingClientRect()
          const target = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          return (
            !el.contains(target) || r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight
          )
        })
        .map((el) => el.id)
    })
    assert.deepEqual(limits, [], 'Controls outside the pause menu at ' + width + '×' + height)
  }
  assert.deepEqual(await selected(), ['resume'])
  await mobile.tap('#quit')
  await mobile.tap('#chapters')
  assert.equal(await mobile.locator('.destination').count(), 3)
  assert.equal(await mobile.locator('.destination:disabled').count(), 2)
  assert.deepEqual(errors, [])
  console.log('Touch defaults and pause buttons across five viewport sizes passed')
} finally {
  await browser.close()
}
