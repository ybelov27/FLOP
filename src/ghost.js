import { power, step } from './sim.js'

// One key every 10 physics ticks (12 Hz), plus exact takeoff, impact and
// checkpoint boundaries. Integer centimetres and centiradians fit in plain
// JSON. A one-element key marks a gap with no fish on screen.
const stride = 10
const maxTicks = Math.round(360 / step)
const maxKeys = 5000
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const quantize = (n) => Math.round(n * 100)
const damp = 1 - Math.exp(-17 * step)

export function createTape(skin = 0) {
  const side = skin === 1 ? 0.73 : 1.34
  const frames = []
  let previous,
    falls = 0,
    air = false,
    boosting = false,
    flick = -1
  let yaw = 0.86,
    valid = true

  function append(frame) {
    if (frames.at(-1)?.[0] === frame[0]) return
    if (frames.length >= maxKeys) valid = false
    else frames.push(frame)
  }

  function sample(g) {
    if (!valid) return
    const tick = Math.round(g.t / step)
    const delta = tick - (previous?.[0] ?? 0)
    if (
      !Number.isFinite(g.pads?.[0]?.y) ||
      delta < 0 ||
      delta > 1 ||
      tick > maxTicks ||
      Math.abs(g.t / step - tick) > 0.00001 ||
      ![g.t, g.x, g.y, g.s, g.vx, g.vs, g.vy, g.aim, g.charge].every(Number.isFinite)
    ) {
      valid = false
      return
    }
    if (previous && !delta) return
    if (!previous && tick === 1) append([0, 0, quantize(g.pads[0].y), 0, 86, 0, quantize(side)])

    const cut = g.respawn > 0 || g.falls !== falls
    falls = g.falls
    const flying = g.stand < 0
    const boundary = !previous || cut !== (previous.length === 1) || flying !== air || boosting !== g.boosted
    if (previous && boundary) append(previous)
    if (g.boosted && !boosting) flick = g.t
    boosting = g.boosted
    air = flying

    if (cut) {
      yaw = 0.86
      flick = -1
      previous = [tick]
    } else {
      // Use the playable rig’s YXZ pose, keeping the height in simulation space.
      const rest = g.holding || Math.abs(g.aim) > 0.01 ? 0 : 0.86
      const heading = flying ? -Math.atan2(g.vx, g.vs) : rest - g.aim
      yaw = angle(yaw + angle(heading - yaw) * damp)
      const pitch = flying ? Math.atan2(g.vy, Math.hypot(g.vs, g.vx) + 3) * 0.84 : 0
      const spin = Math.max(0, 1 - (g.t - flick) / 0.43)
      const roll =
        (flying ? 0.11 * Math.sin(g.t * 16) : side - 0.87 * power(g)) +
        Math.PI * 2 * spin * spin * (3 - 2 * spin)
      previous = [
        tick,
        quantize(g.x),
        quantize(g.y),
        quantize(g.s),
        quantize(yaw),
        quantize(pitch),
        quantize(angle(roll)),
      ]
    }
    if (boundary || tick - frames.at(-1)[0] >= stride) append(previous)
  }

  function finish(g) {
    sample(g)
    if (!valid || !previous || g.t <= 0) return null
    append(previous)
    const raw = { version: 1, duration: g.t, frames }
    return valid && readTape(raw) ? raw : null
  }

  return { sample, finish }
}

export function readTape(raw) {
  if (raw?.version !== 1) return null
  const { duration, frames } = raw
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !Array.isArray(frames) ||
    frames.length < 2 ||
    frames.length > maxKeys
  )
    return null
  let prev
  for (const frame of frames) {
    if (!Array.isArray(frame) || (frame.length !== 1 && frame.length !== 7)) return null
    for (const n of frame) if (!Number.isSafeInteger(n)) return null
    const [tick, x, y, s, yaw, pitch, roll] = frame
    const gap = tick - (prev?.[0] ?? 0)
    if (tick > maxTicks || (prev ? gap <= 0 || gap > stride : tick !== 0)) return null
    if (frame.length === 7) {
      if (
        Math.abs(x) > 5000 ||
        Math.abs(y) > 2000 ||
        s < -2500 ||
        s > 15000 ||
        Math.max(Math.abs(yaw), Math.abs(pitch), Math.abs(roll)) > 315
      )
        return null
      // Discontinuous positions require an intervening gap marker.
      if (prev?.length === 7 && Math.hypot(x - prev[1], y - prev[2], s - prev[3]) > 40 * gap * step * 100 + 2)
        return null
    }
    prev = frame
  }
  if (frames[0].length !== 7 || prev.length !== 7 || Math.abs(duration / step - prev[0]) > 0.00001)
    return null

  function at(t) {
    if (!Number.isFinite(t) || t < 0 || t > duration) return null
    const tick = t / step
    let low = 0,
      high = frames.length
    while (high - low > 1) {
      const mid = (low + high) >> 1
      if (frames[mid][0] <= tick + 0.00001) low = mid
      else high = mid
    }
    const a = frames[low],
      b = frames[high] ?? a
    if (a.length === 1 || (b.length === 1 && tick > a[0] + 0.00001)) return null
    const k = a === b || b.length === 1 ? 0 : Math.max(0, (tick - a[0]) / (b[0] - a[0]))
    const mix = (i) => (k ? (a[i] + (b[i] - a[i]) * k) / 100 : a[i] / 100)
    const turn = (i) => (k ? a[i] / 100 + angle((b[i] - a[i]) / 100) * k : a[i] / 100)
    return { x: mix(1), y: mix(2), s: mix(3), yaw: turn(4), pitch: turn(5), roll: turn(6) }
  }

  return { duration, at }
}
