// Standard Gamepad layout. Sample once per animation frame so button edges
// can't fire more than once when the simulation catches up with the GPU.
const neutral = Object.freeze({ x: 0, y: 0 })
const A = 1,
  B = 2,
  Y = 4,
  START = 8
const haptics = {
  // Duration in milliseconds, low-frequency motor, high-frequency motor.
  land: [36, 0.12, 0.21],
  tail: [55, 0.07, 0.4],
  hit: [135, 0.7, 0.52],
  token: [72, 0.08, 0.48],
  save: [94, 0.25, 0.36],
  win: [240, 0.64, 0.72],
}

function sample(pad) {
  const button = (i) => (pad.buttons?.[i]?.pressed || pad.buttons?.[i]?.value > 0.5 ? 1 : 0)
  const buttons = (button(0) * A) | (button(1) * B) | (button(3) * Y) | (button(9) * START)
  const left = button(14),
    right = button(15),
    up = button(12),
    down = button(13)
  let x = right - left,
    y = up - down
  if (!(left || right || up || down)) {
    const a = pad.axes?.[0],
      b = pad.axes?.[1]
    const length = Math.hypot(a, b)
    // Radial dead zone, gentle response for fine aim, full input at 96%.
    if (Number.isFinite(length) && length > 0.2) {
      const t = Math.min(1, (length - 0.2) / 0.76)
      const scale = (t * (0.7 + 0.3 * t)) / length
      x = a * scale || 0
      y = -b * scale || 0
    }
  }
  return { buttons, x, y }
}

// Keep the current direction through small movements near the threshold
// and only move one item for a diagonal input. Menus use screen coordinates.
function direction(x, y, previous) {
  if (previous && (Math.abs(previous) === 1 ? x : y) * Math.sign(previous) > 0.26) {
    const primary = Math.abs(previous) === 1 ? Math.abs(x) : Math.abs(y)
    if (primary + 0.13 >= Math.max(Math.abs(x), Math.abs(y))) return previous
  }
  if (Math.max(Math.abs(x), Math.abs(y)) < 0.49) return 0
  return Math.abs(y) >= Math.abs(x) ? Math.sign(y) * 2 : Math.sign(x)
}

const platform = {
  read: () => globalThis.navigator?.getGamepads?.(),
  focused: () => !globalThis.document?.hidden && (globalThis.document?.hasFocus?.() ?? true),
  now: () => performance.now(),
}

/**
 * poll() returns {x,y} with positive y forward when playing() is true.
 * Otherwise navigate(dx,dy) steps menus, with positive dy down.
 * confirm(true/false) tracks A. back(), start() and retry() fire once on
 * B, Start and Y respectively. Retry only fires during gameplay.
 * activity() lets the UI switch prompts. On disconnect(), cancel any held
 * charge and pause. Rumble accepts land, tail, hit, token, save or win.
 * All callbacks are optional. The second argument injects device I/O in tests.
 */
export function makeController(handlers = {}, options = {}) {
  const { read, focused, now } = { ...platform, ...options }
  let active,
    pressed = 0,
    confirming = false,
    moving = false
  let playing,
    center = false,
    menu = 0,
    next = 0,
    reset = false
  let strength = 0,
    until = 0

  function disconnect() {
    if (!active) return neutral
    active = null
    pressed = menu = until = 0
    moving = confirming = false
    reset = true
    handlers.disconnect?.()
    return neutral
  }

  function poll() {
    let pad, state
    try {
      if (!focused()) {
        confirming = false
        reset = true
        return neutral
      }
      const pads = read() ?? []
      for (const candidate of pads) {
        if (!candidate || candidate.connected === false || candidate.mapping !== 'standard') continue
        if (active && (candidate.index !== active.index || candidate.id !== active.id)) continue
        const input = sample(candidate)
        if (active || input.buttons || input.x || input.y) {
          pad = candidate
          state = input
          break
        }
      }
    } catch {
      return disconnect()
    }
    if (!pad) {
      if (active) return disconnect()
      reset = false
      return neutral
    }

    active = pad
    const { buttons, x, y } = state
    const held = !!(x || y)
    const down = buttons & ~pressed
    pressed = buttons
    const play = !!handlers.playing?.()
    if (reset || (playing !== undefined && play !== playing)) {
      center = true
      menu = 0
    }
    playing = play
    if (!held) center = false
    if (reset) {
      reset = !!buttons
      return neutral
    }

    if (down || (held && !moving && !center)) handlers.activity?.()
    moving = held
    // A pause or retry always wins over simultaneous jump input.
    if (down & (B | START) || (play && down & Y)) {
      confirming = false
      if (down & B) handlers.back?.()
      else if (down & START) handlers.start?.()
      else handlers.retry?.()
      return neutral
    }
    if (down & A) {
      confirming = true
      handlers.confirm?.(true)
    } else if (confirming && !(buttons & A)) {
      confirming = false
      handlers.confirm?.(false)
    }

    if (center) return neutral
    if (play) return { x, y }
    if (buttons) return neutral

    const dir = direction(x, -y, menu)
    if (!dir) menu = 0
    else if (dir !== menu || now() >= next) {
      next = now() + (dir !== menu ? 365 : 115)
      menu = dir
      handlers.navigate?.(Math.abs(dir) === 1 ? dir : 0, Math.abs(dir) === 2 ? dir / 2 : 0)
    }
    return neutral
  }

  function rumble(kind) {
    if (!active || !Object.hasOwn(haptics, kind)) return
    try {
      if (!focused()) return
      const [duration, strongMagnitude, weakMagnitude] = haptics[kind]
      const level = strongMagnitude + weakMagnitude
      if (now() < until && level < strength) return
      strength = level
      until = now() + duration
      const motor = active.vibrationActuator
      const result = motor?.playEffect
        ? motor.playEffect('dual-rumble', { duration, startDelay: 0, strongMagnitude, weakMagnitude })
        : active.hapticActuators?.[0]?.pulse?.(Math.max(strongMagnitude, weakMagnitude), duration)
      result?.catch?.(() => {})
    } catch {
      // Some browsers expose a motor even when the current connection
      // cannot drive it. Haptic feedback is always optional.
    }
  }

  return { poll, rumble }
}
