// Run with `node tests/audio.mjs`. Chromium gets all files from disk, and
// mixes into an OfflineAudioContext without using the speakers or microphone.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const library = new URL('../public/audio/', import.meta.url)
const files = (await readdir(library)).filter((name) => name.endsWith('.mp3'))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname === '/')
      return route.fulfill({ contentType: 'text/html', body: '<title>Sound test</title>' })
    if (pathname === '/audio.js') {
      return route.fulfill({
        path: fileURLToPath(new URL('../src/audio.js', import.meta.url)),
        contentType: 'text/javascript',
      })
    }
    if (pathname.startsWith('/audio/') && files.includes(pathname.slice(7))) {
      return route.fulfill({
        path: fileURLToPath(new URL(pathname.slice(7), library)),
        contentType: 'audio/mpeg',
      })
    }
    return route.abort()
  })
  await page.goto('https://flop.test/')
  const result = await page.evaluate(async (files) => {
    const { soundtrack } = await import('/audio.js')
    const rate = 48000
    const context = new OfflineAudioContext(2, rate * 3, rate)
    const assets = {}
    for (const name of files) {
      const buffer = await context.decodeAudioData(await (await fetch('./audio/' + name)).arrayBuffer())
      let peak = 0,
        seam = 0,
        onset = Infinity,
        peakTime = 0
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const samples = buffer.getChannelData(channel)
        seam = Math.max(seam, Math.abs(samples[0] - samples.at(-1)))
        for (let i = 0; i < samples.length; i++) {
          const sample = Math.abs(samples[i])
          if (sample > 0.015) onset = Math.min(onset, i / rate)
          if (sample > peak) {
            peak = sample
            peakTime = i / rate
          }
        }
      }
      assets[name.slice(0, -4)] = { peak, peakTime, onset, seam, duration: buffer.duration }
    }

    // Keep the real mix graph and decode path, changing only its destination.
    window.AudioContext = function () {
      return context
    }
    const makeSource = context.createBufferSource.bind(context)
    let loops = 0,
      loaded = 0
    const decode = context.decodeAudioData.bind(context)
    context.decodeAudioData = async (data) => {
      const buffer = await decode(data)
      loaded++
      return buffer
    }
    context.createBufferSource = () => {
      const src = makeSource()
      const start = src.start.bind(src)
      src.start = () => {
        if (src.loop) loops++
        start()
      }
      return src
    }
    const settings = { sound: true, music: 0.78, effects: 0.85 }
    const audio = soundtrack(settings)
    audio.start()
    const waitFor = async (ready) => {
      const start = performance.now()
      while (!ready()) {
        if (performance.now() - start > 5000) throw new Error('Audio decode timed out')
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
    }
    await waitFor(() => loops === 2)
    for (const scene of [1, 2]) {
      audio.location(scene)
      await waitFor(() => loops === 2 + scene)
    }
    await waitFor(() => loaded === files.length)
    const steps = [
      [
        0.7,
        () => {
          audio.sound('air', 0.43)
          audio.sound('slap', 0.34, 1.45)
        },
      ],
      [
        1.5,
        () => {
          audio.sound('crash', 0.62)
          audio.sound('slap', 0.63)
          audio.sound('coin', 0.55)
        },
      ],
      [
        1.8,
        () => {
          audio.sound('gull', 0.35, 1, -0.8)
          audio.chirp(370, 1290, 0.44)
        },
      ],
      [
        1.9,
        () => {
          audio.cut()
          audio.quiet(true)
        },
      ],
      [
        2.2,
        () => {
          settings.sound = false
          audio.mix()
        },
      ],
      [
        2.6,
        () => {
          settings.sound = true
          audio.mix()
        },
      ],
    ]
    for (const [time, apply] of steps) {
      context.suspend(time).then(() => {
        apply()
        context.resume()
      })
    }
    const mix = await context.startRendering()
    const peak = (from, to) => {
      let amplitude = 0
      for (let channel = 0; channel < mix.numberOfChannels; channel++) {
        for (const sample of mix.getChannelData(channel).subarray(from * rate, to * rate)) {
          amplitude = Math.max(amplitude, Math.abs(sample))
        }
      }
      return amplitude
    }
    return { assets, loops, max: peak(0, 3), muted: peak(2.45, 2.59), resumed: peak(2.8, 3) }
  }, files)
  assert.deepEqual(errors, [])
  for (const [name, metrics] of Object.entries(result.assets)) {
    assert.ok(metrics.peak < 0.96 && metrics.peak > 0.02, name + ' clipped or silent')
    assert.ok(metrics.seam < 0.01, name + ' has a discontinuous boundary')
  }
  for (const cue of ['slap', 'paper', 'crash', 'coin', 'knife', 'splash']) {
    assert.ok(result.assets[cue].onset < 0.04, cue + ' has too much lead-in')
  }
  assert.equal(result.assets.caper.duration, 64)
  assert.ok(Math.abs(result.assets.cart.peakTime - 3.93) < 0.1)
  assert.equal(result.loops, 4)
  assert.ok(result.max > 0.1 && result.max < 1)
  assert.ok(result.muted < 0.0001 && result.resumed > 0.001)
  console.log(
    files.length +
      ' cues decoded. Offline mix peak ' +
      (20 * Math.log10(result.max)).toFixed(2) +
      ' dBFS. Mute and resume passed.',
  )
} finally {
  await browser.close()
}
