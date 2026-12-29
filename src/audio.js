import { resource } from './resource.js'
// The music and room tones have crossfades baked into the MP3s. Keep each
// loop on the Web Audio clock so a busy frame never delays a repeat.
const locations = ['kitchen', 'market', 'pier']
const ambienceLevel = [1.28, 1, 0.79]
const sceneSounds = [
  ['knife', 'cart'],
  ['ferry', 'boat'],
  ['gull', 'reel'],
]
const common = ['paper', 'slap', 'air', 'splash', 'coin', 'spring', 'crash', 'bell']
const detune = {
  slap: 0.028,
  air: 0.034,
  spring: 0.023,
  crash: 0.047,
  splash: 0.044,
  knife: 0.021,
  gull: 0.029,
}

export function soundtrack(settings) {
  let ctx, master, music, atmos, foley, activeRoom
  let scene = 0,
    quiet = false,
    hidden = false,
    generation = 0
  const sounds = new Map(),
    loading = new Map(),
    transients = new Map()

  function channel(output, level = 1) {
    const gain = ctx.createGain()
    gain.gain.value = level
    gain.connect(output)
    return gain
  }

  function volume(node, value, time = 0.055) {
    node.gain.setTargetAtTime(value, ctx.currentTime, time)
  }

  function mix() {
    if (!ctx) return
    volume(master, settings.sound ? 1 : 0, 0.012)
    volume(music, (quiet ? 0.26 : 0.55) * settings.music)
    volume(atmos, (quiet ? 0.105 : 0.18) * settings.effects)
    volume(foley, settings.effects, 0.014)
  }

  // Deduplicate a cue requested while its scene is still warming up. A
  // temporary download failure should remain retryable on the next use.
  function load(key) {
    if (sounds.has(key)) return Promise.resolve(sounds.get(key))
    if (loading.has(key)) return loading.get(key)
    const pending = fetch(resource('./audio/' + key + '.mp3'))
      .then((response) => {
        if (!response.ok) throw new Error('Audio unavailable')
        return response.arrayBuffer()
      })
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then((buffer) => {
        sounds.set(key, buffer)
        return buffer
      })
      .catch(() => console.warn('Audio unavailable', key))
      .finally(() => loading.delete(key))
    loading.set(key, pending)
    return pending
  }

  function source(buffer, output, rate = 1, loop = false) {
    const node = ctx.createBufferSource()
    node.buffer = buffer
    node.playbackRate.value = rate
    node.loop = loop
    node.connect(output)
    node.start()
    return node
  }

  function location(i) {
    scene = i
    if (!ctx) return
    const key = locations[i]
    for (const effect of sceneSounds[i]) load(effect)
    if (activeRoom?.key === key) return
    load(key).then((buffer) => {
      // The player can leave a chapter before its ambience finishes loading.
      if (!buffer || activeRoom?.key === key) return
      if (scene !== i) {
        sounds.delete(key)
        return
      }
      const previous = activeRoom
      if (previous) {
        volume(previous.gain, 0, 0.11)
        previous.src.stop(ctx.currentTime + 0.68)
        previous.src.onended = () => previous.gain.disconnect()
        sounds.delete(previous.key)
      }
      const gain = channel(atmos, 0)
      activeRoom = { key, gain, src: source(buffer, gain, 1, true) }
      volume(gain, ambienceLevel[i], 0.13)
    })
  }

  function background(inactive) {
    hidden = inactive
    if (!ctx || ctx.state === 'closed') return
    if (inactive) ctx.suspend().catch(() => {})
    else if (ctx.state !== 'running') ctx.resume().catch(() => {})
  }

  function start() {
    if (!ctx) {
      // Browsers require a gesture. Keep controls usable even on devices
      // which have no available audio output or a disabled audio context.
      if (!window.AudioContext) return
      try {
        ctx = new AudioContext({ latencyHint: 'interactive' })
      } catch {
        return
      }
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -6
      limiter.knee.value = 6
      limiter.ratio.value = 12
      limiter.attack.value = 0.002
      limiter.release.value = 0.14
      limiter.connect(ctx.destination)
      master = channel(limiter, settings.sound ? 1 : 0)
      music = channel(master, 0)
      atmos = channel(master, 0)
      foley = channel(master)
      mix()
      for (const key of common) load(key)
      location(scene)
      load('caper').then((buffer) => {
        if (buffer) source(buffer, music, 1, true)
      })
    }
    if (!hidden) background(false)
  }

  function track(node, gain, pan) {
    transients.set(node, gain)
    node.onended = () => {
      transients.delete(node)
      node.disconnect()
      gain.disconnect()
      pan?.disconnect()
    }
  }

  function sound(key, level = 1, rate = 1, pan = 0) {
    if (!ctx || !settings.sound || hidden) return
    if (!sounds.has(key)) {
      // Allow a first tap to wait briefly for decoding. Never play a stale
      // impact seconds later, or after a movie has been skipped.
      const now = performance.now(),
        token = generation
      load(key).then((buffer) => {
        if (buffer && token === generation && performance.now() - now < 95) {
          sound(key, level, rate, pan)
        }
      })
      return
    }
    const pos = pan && ctx.createStereoPanner ? ctx.createStereoPanner() : null
    if (pos) {
      pos.pan.value = Math.min(1, Math.max(-1, pan))
      pos.connect(foley)
    }
    const gain = channel(pos || foley, level)
    const pitch = rate * (1 + (detune[key] || 0) * (2 * Math.random() - 1))
    track(source(sounds.get(key), gain, pitch), gain, pos)
  }

  function chirp(from, to, length = 0.17, vol = 0.1, delay = 0) {
    if (!ctx || !settings.sound || hidden) return
    const t = ctx.currentTime + delay,
      osc = ctx.createOscillator(),
      amp = channel(foley, 0)
    osc.frequency.setValueAtTime(from, t)
    osc.frequency.exponentialRampToValueAtTime(to, t + length)
    amp.gain.setValueAtTime(0.0001, t)
    amp.gain.exponentialRampToValueAtTime(vol, t + 0.012)
    amp.gain.exponentialRampToValueAtTime(0.0001, t + length)
    track(osc, amp)
    osc.connect(amp)
    osc.start(t)
    osc.stop(t + length + 0.02)
  }

  function cut() {
    generation++
    for (const [clip, gain] of transients) {
      gain.gain.cancelScheduledValues(ctx.currentTime)
      volume(gain, 0, 0.004)
      clip.stop(ctx.currentTime + 0.025)
    }
  }

  return {
    start,
    sound,
    chirp,
    mix,
    cut,
    quiet(on) {
      quiet = on
      mix()
    },
    location,
    background,
  }
}
