// Exercise the production fallback files, then induce a real WebGL context
// loss while the fish is in the air and verify that recovery pauses the run.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const url = process.argv[2] || 'http://localhost:4173/'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 920, height: 540 } })
  const errors = []
  const fallbacks = []
  page.on('request', (r) => {
    if (r.url().endsWith('.glb')) fallbacks.push(r.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (/GL_INVALID|GL_OUT_OF_MEMORY|program not valid|shader error/i.test(m.text())) errors.push(m.text())
  })
  await page.route(/(\/packs\/cast-[\w-]+\.bin|\/cover(-phone)?\.webp|\.woff2)$/, (r) => r.abort())
  await page.goto(url, { timeout: 90000 })
  await page.waitForSelector('#home:visible', { timeout: 60000 })
  assert.ok(fallbacks.some((u) => u.endsWith('salmon.glb')))
  assert.equal(await page.locator('#cover img').isVisible(), false)
  await page.click('#start')
  await page.click('#go')
  await page.keyboard.down('Space')
  await page.waitForSelector('#range:visible')
  await page.waitForFunction(() => document.getElementById('range').textContent === 'Release')
  await page.waitForTimeout(100)
  await page.keyboard.up('Space')
  await page.waitForFunction(() => document.getElementById('tutorial').textContent.includes('Tail flick'))
  await page.evaluate(() => {
    window.loss = document.getElementById('game').getContext('webgl2').getExtension('WEBGL_lose_context')
    if (!window.loss) throw new Error('Missing WebGL test extension')
    window.loss.loseContext()
  })
  await page.waitForSelector('#reload:visible', { timeout: 3500 })
  assert.match(await page.textContent('#status'), /graphics/i)
  const time = await page.textContent('#timer')
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('flop-v1')).runs[0].jumps), 1)
  await page.waitForTimeout(450)
  assert.equal(await page.textContent('#timer'), time)
  await page.evaluate(() => window.loss.restoreContext())
  await page.waitForSelector('#resume:visible', { timeout: 10000 })
  assert.equal(await page.textContent('#timer'), time)
  await page.click('#resume')
  // Wall time does not tell us when the flight ends, especially while
  // the driver is rebuilding resources. Check the actual plate smash.
  await page.waitForFunction(() => document.getElementById('callout').textContent.includes('damage!'), null, {
    timeout: 7000,
  })
  assert.match(await page.textContent('#tutorial'), /click to charge/)
  assert.notEqual(await page.textContent('#timer'), time)
  if (process.env.CAPTURE) await page.screenshot({ path: '.cache/recovery.jpg', quality: 95 })
  await page.keyboard.down('Space')
  await page.waitForSelector('#range:visible', { timeout: 3000 })
  await page.keyboard.up('Space')
  assert.deepEqual(errors, [])
  console.log('Missing cast, font and cover, live graphics loss, save and resume passed')
} finally {
  await browser.close()
}
