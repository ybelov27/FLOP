// Verify that photo mode freezes the actual game and exports a full-size PNG.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { launch } from './engine.js'

const url = process.argv[2] || 'http://localhost:4173/'
const browser = await launch()
try {
  for (const phone of [false, true]) {
    const page = await browser.newPage({
      viewport: phone ? { width: 390, height: 844 } : { width: 1200, height: 720 },
      hasTouch: phone,
    })
    const errors = []
    page.on('console', (m) => {
      if (m.type() === 'error' || /GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())) errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(url, { timeout: 90000 })
    await page.click('#start', { timeout: 60000 })
    await page.click('#go')
    await page.waitForTimeout(500)
    if (phone) {
      await page.tap('#pause')
      await page.tap('#photoMode')
    } else await page.keyboard.press('KeyV')
    await page.waitForSelector('#photoSave:visible')
    await page.waitForTimeout(280)
    const timer = await page.textContent('#timer')
    const id = phone ? 'phone' : 'desktop'
    if (process.env.CAPTURE) await page.screenshot({ path: '.cache/' + id + '-photo.jpg', quality: 93 })
    await page.click('#photoClean')
    assert.equal(await page.isVisible('#photoExit'), false)
    await page.mouse.click(180, 250)
    await page.waitForSelector('#photoSave:visible')
    await page.mouse.move(180, 240)
    await page.mouse.down()
    await page.mouse.move(180 + (phone ? 20 : 76), 260, { steps: 4 })
    await page.mouse.up()
    await page.click('#photoMinus')
    const result = page.waitForEvent('download')
    await page.click('#photoSave')
    const file = await result
    const png = await readFile(await file.path())
    assert.equal(png.toString('ascii', 1, 4), 'PNG')
    const w = png.readUInt32BE(16),
      h = png.readUInt32BE(20)
    assert.ok(Math.max(w, h) >= 1919)
    assert.ok(png.length > 100000, 'PNG is empty')
    if (process.env.CAPTURE) await file.saveAs('.cache/' + id + '-capture.png')
    assert.equal(await page.textContent('#timer'), timer)
    await page.click('#photoExit')
    await page.click('#resume')
    await page.waitForTimeout(320)
    assert.notEqual(await page.textContent('#timer'), timer)
    assert.deepEqual(errors, [])
    await page.close()
    console.log('Photo mode passed on', id, w + '×' + h, png.length, 'bytes')
  }
} finally {
  await browser.close()
}
