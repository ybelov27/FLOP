// Cold browser contexts against the local production build. Never fetch third-party resources.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const base = new URL(process.argv[2] || 'http://localhost:4173/')
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))

async function check(test) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = [],
    files = [],
    packs = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (/GL_INVALID|GL_OUT_OF_MEMORY|WebGL: CONTEXT_LOST/.test(message.text())) errors.push(message.text())
  })
  let recovered = false
  try {
    await page.addInitScript((name) => {
      if (name === 'noDecompression') window.DecompressionStream = undefined
    }, test)
    await page.route('**/*', async (route) => {
      const href = route.request().url()
      if (!href.startsWith(base.href))
        return href.startsWith('blob:') || href.startsWith('data:') ? route.continue() : route.abort()
      const url = href.slice(base.href.length)
      if (url.startsWith('packs/')) packs.push(url)
      if (url.startsWith('models/')) files.push(url)
      if (test === 'recovery' && !recovered && url === 'models/salmon.glb') return route.abort('failed')
      if (test === 'recovery' && !recovered && url.startsWith('packs/cast-'))
        return route.fulfill({ status: 404, body: '' })
      if (test === 'truncated' && url.startsWith('packs/sets-')) {
        const response = await route.fetch()
        const bytes = await response.body()
        return route.fulfill({ status: 200, body: bytes.subarray(0, -20) })
      }
      if (test === 'optional' && /anton-latin|cover\.webp|assets\/pier-.*\.webp/.test(url))
        return route.abort('failed')
      return route.continue()
    })
    await page.goto(base.href, { waitUntil: 'domcontentloaded' })
    if (test === 'recovery') {
      await page.waitForSelector('#reload:visible', { timeout: 30000 })
      assert.match(await page.textContent('#status'), /connection/i)
      recovered = true
      await page.click('#reload')
    }
    await page.waitForSelector('#home:visible, #reload:visible', { timeout: 30000 })
    assert.equal(await page.isVisible('#home'), true, await page.textContent('#status'))
    if (test === 'normal') assert.equal(files.length, 0)
    if (test === 'noDecompression') {
      assert.equal(packs.length, 0)
      assert.ok(files.includes('models/salmon.glb') && files.some((url) => url.endsWith('.webp')))
    }
    if (test === 'truncated') {
      assert.ok(files.includes('models/chef.glb'))
      assert.ok(!files.includes('models/salmon.glb'))
      assert.ok(!files.some((url) => url.endsWith('.webp')))
    }
    if (test === 'normal' || test === 'optional') {
      await page.click('#chapters')
      const pier = page.locator('#level2 .landscape')
      if (test === 'optional') {
        const preview = await pier.evaluate(async (el) => {
          const style = getComputedStyle(el, '::before')
          const image = new Image()
          image.src = style.backgroundImage.slice(4, -1).replace(/^["']|["']$/g, '')
          await image.decode()
          return [image.src.startsWith('data:image/webp'), image.naturalWidth, style.opacity]
        })
        assert.deepEqual(preview, [true, 256, '1'])
      } else {
        await page.waitForFunction(
          () => getComputedStyle(document.querySelector('#level2 .landscape'), '::before').opacity === '0',
        )
      }
      await page.click('#close')
    }
    await page.click('#start')
    await page.click('#go')
    await page.waitForFunction(() => document.body.dataset.mode === 'play')
    await page.waitForFunction(() => document.querySelector('#timer')?.textContent)
    assert.deepEqual(errors, [])
    console.log(test, 'passed with', files.length, 'individual asset requests')
  } finally {
    await page.close()
  }
}

try {
  for (const name of ['normal', 'noDecompression', 'truncated', 'recovery', 'optional']) await check(name)
} finally {
  await browser.close()
}
