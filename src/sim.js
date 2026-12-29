import { route } from './story.js'
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export const step = 1 / 120
export const gravity = 23
export const px = (p, t) => p.x + (p.event === 'move' ? Math.sin(t * 1.5 + p.i) * 1.75 : 0)
export const hazard = (p, t) =>
  p.event === 'knife'
    ? { x: p.x, y: p.y + 1.95 + 1.76 * Math.tanh(3 * Math.cos(3.8 * t)) }
    : { x: p.x + Math.sin(t * 2.5) * 3.6, y: p.y + (p.event === 'gull' ? 1.3 : 0.56) }
export const hasHazard = (p) => ['knife', 'gull', 'melon'].includes(p.event)
export const onPad = (p, x, s, t) =>
  Math.abs(x - px(p, t)) < p.w * 0.48 + 0.09 &&
  Math.abs(s - p.s) < p.d * 0.48 + 0.09 &&
  (!['pan', 'sand'].includes(p.kind) || Math.hypot((x - px(p, t)) / p.w, (s - p.s) / p.d) < 0.52)

export function game(chapter = 0) {
  const pads = route(chapter)
  return {
    chapter,
    pads,
    t: 0,
    x: 0,
    s: 0,
    y: pads[0].y,
    vx: 0,
    vs: 0,
    vy: 0,
    stand: 0,
    checkpoint: 0,
    aim: 0,
    charge: 0,
    holding: false,
    flight: 0,
    boosted: false,
    bumped: false,
    offset: 0,
    falls: 0,
    jumps: 0,
    damage: 0,
    combo: 0,
    bestCombo: 0,
    tokens: new Set(),
    broken: new Set(),
    furthest: 0,
    won: false,
    respawn: 0,
    events: [],
  }
}
export function restore(g) {
  const p = g.pads[g.checkpoint]
  Object.assign(g, {
    stand: p.i,
    x: p.x,
    s: p.s,
    y: p.y,
    aim: 0,
    charge: 0,
    holding: false,
    flight: 0,
    vx: 0,
    vs: 0,
    vy: 0,
    offset: 0,
    combo: 0,
    respawn: 0,
    bumped: false,
    boosted: false,
  })
  g.events.push({ type: 'restore' })
}
export function hold(g) {
  if (g.won || g.respawn || g.holding) return
  if (g.stand < 0) {
    if (!g.boosted && g.flight > 0.08 && g.y > -1.65) {
      g.boosted = true
      g.vy = Math.max(g.vy, 5.2)
      g.vs = Math.max(4, g.vs * 0.83)
      g.events.push({ type: 'tail' })
    }
  } else {
    g.holding = true
    g.charge = 0
  }
}
export function power(g) {
  return 1 - Math.abs(((g.charge / 0.98) % 2) - 1)
}
export function launch(g, q = power(g)) {
  const spring = g.pads[g.stand].boost
  const vy = (8.6 + 3.15 * q) * (spring ? 1.12 : 1)
  const speed = ((2.45 + 7.7 * q) * (spring ? 1.34 : 1) * gravity) / (2 * vy)
  return { vx: speed * Math.sin(g.aim), vs: speed * Math.cos(g.aim), vy }
}
export function release(g, heldSide = 0) {
  if (!g.holding || g.stand < 0) return
  const impulse = launch(g)
  g.events.push({ type: 'jump', spring: g.pads[g.stand].boost })
  Object.assign(g, impulse, {
    holding: false,
    steerLock: Math.sign(heldSide),
    stand: -1,
    flight: 0,
    boosted: false,
    bumped: false,
    charge: 0,
  })
  g.jumps++
}
function strikes(p, time, x, y, s) {
  if (!hasHazard(p) || Math.abs(s - p.s) > 1.1) return false
  const h = hazard(p, time)
  return (
    Math.abs(x - h.x) < (p.event === 'knife' ? 1.32 : 1) &&
    Math.abs(y + 0.46 - h.y) < (p.event === 'knife' ? 0.7 : 1)
  )
}

// Preview is evaluated on the same fixed steps as the live simulation. Even
// the last few cm of overhang on a moving raft and the knife timing matter.
export function predict(g, q = power(g)) {
  const { vx, vy, vs } = launch(g, q),
    { x, y, s } = g
  const at = (t) => [x + vx * t, y + vy * t - 0.5 * gravity * t * t, s + vs * t]
  let end = Math.ceil((vy + Math.sqrt(vy * vy + 2 * gravity * (y + 3.4))) / gravity / step) * step
  let pad, threat
  for (const p of g.pads) {
    const root = (vy + Math.sqrt(vy * vy + 2 * gravity * (y - p.y))) / gravity
    const t = Math.ceil((root - 1e-10) / step) * step
    if (t < end && onPad(p, x + vx * t, s + vs * t, g.t + t)) {
      end = t
      pad = p
    }
  }
  for (const p of g.pads) {
    if (!hasHazard(p) || p.i <= g.furthest || p.s + 1.1 < s || p.s - 1.1 > s + vs * end) continue
    const first = Math.max(1, Math.ceil((p.s - 1.1 - s) / vs / step))
    for (let n = first; n * step < end + 0.00001; n++) {
      const t = n * step
      if (strikes(p, g.t + t, ...at(t))) {
        threat = p
        break
      }
    }
  }
  return { end, pad, threat, at, safe: !!pad && pad.i !== g.stand && !threat }
}
function land(g, p) {
  const fresh = p.i > g.furthest
  g.stand = p.i
  g.offset = g.x - px(p, g.t)
  g.y = p.y
  g.vx = g.vs = g.vy = g.aim = g.flight = 0
  const dist = Math.hypot(g.offset, g.s - p.s)
  g.combo = fresh && dist < 1.35 ? g.combo + 1 : 0
  g.bestCombo = Math.max(g.combo, g.bestCombo)
  g.furthest = Math.max(p.i, g.furthest)
  g.events.push({ type: 'land', p, fresh, center: g.combo > 0 })
  if (p.save && p.i > g.checkpoint) {
    g.checkpoint = p.i
    g.events.push({ type: 'save', p })
  }
  if (p.event === 'crash' && !g.broken.has(p.i)) {
    g.broken.add(p.i)
    g.damage += 125 + p.i * 25
    g.events.push({ type: 'smash', p })
  }
  if (p.event === 'end') {
    g.won = true
    g.events.push({ type: 'win' })
  }
}
export function tick(g, side = 0, forward = 0, dt = step) {
  if (g.won) return
  g.t += dt
  if (g.respawn > 0) {
    g.respawn -= dt
    if (g.respawn <= 0) restore(g)
    return
  }
  if (g.stand >= 0) {
    g.x = px(g.pads[g.stand], g.t) + g.offset
    g.aim = clamp(g.aim + side * 1.6 * dt, -1.48, 1.48)
    if (g.holding) g.charge += dt
  } else {
    g.flight += dt
    // Releasing the aim key a frame or two after jump shouldn't move the
    // landing. A new steering input always takes effect immediately.
    if (Math.sign(side) !== g.steerLock || g.flight > 0.1) g.steerLock = 0
    if (g.steerLock) side = 0
    g.vx = clamp(g.vx + side * 12 * dt, -15, 15)
    g.vs = clamp(g.vs + forward * 12 * dt, -7, 17)
    const oldY = g.y
    g.x += g.vx * dt
    g.s += g.vs * dt
    g.y += g.vy * dt - 0.5 * gravity * dt * dt
    g.vy -= gravity * dt
    for (const p of g.pads) {
      if (g.bumped || p.i <= g.furthest || !strikes(p, g.t, g.x, g.y, g.s)) continue
      g.vx = (g.x > hazard(p, g.t).x ? 1 : -1) * 5.5
      g.vy = 4.8
      g.vs *= 0.55
      g.bumped = true
      g.events.push({ type: 'hit', p })
    }
    const p =
      g.vy < 0 && g.pads.find((p) => oldY + 1e-9 >= p.y && g.y - 1e-9 <= p.y && onPad(p, g.x, g.s, g.t))
    if (p) land(g, p)
    if (g.y < -3.4) {
      g.falls++
      g.respawn = 0.57
      g.events.push({ type: 'fall' })
    }
  }
  for (const p of g.pads)
    if (
      p.event === 'gold' &&
      !g.tokens.has(p.i) &&
      Math.hypot(g.x - p.x, g.s - p.s, (g.y - p.y - 0.6) * 0.52) < 1.55
    ) {
      g.tokens.add(p.i)
      g.events.push({ type: 'token', p })
    }
}

// Estimate the centre of the next platform when the fish will reach its height.
// The player still controls power, timing and any offset to dodge an obstacle.
export function leadAngle(g) {
  const next = g.pads[g.stand + 1]
  if (g.stand < 0 || !next) return 0
  const { vy } = launch(g)
  const flight = (vy + Math.sqrt(vy * vy + 2 * gravity * (g.y - next.y))) / gravity
  return clamp(Math.atan2(px(next, g.t + flight) - g.x, next.s - g.s), -1.48, 1.48)
}

export function guidance(g, pred) {
  if (pred.safe) return 'Release'
  if (pred.threat) return { knife: 'Cleaver!', melon: 'Melon!', gull: 'Gull!' }[pred.threat.event]
  const next = g.pads[g.stand + 1]
  if (!next) return ''
  const { vx, vy, vs } = launch(g)
  const flight = (vy + Math.sqrt(vy * vy + 2 * gravity * (g.y - next.y))) / gravity
  const ahead = g.s + vs * flight - next.s
  const off = g.x + vx * flight - px(next, g.t + flight)
  if (ahead < -0.48 * next.d) return 'Too short'
  if (ahead > 0.48 * next.d) return 'Too far'
  return off < 0 ? 'Aim right' : 'Aim left'
}
