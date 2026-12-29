import { clamp } from './sim.js'

// All controls operate on a separate camera pose. No physics tick or particle
// update runs while framing the photo, even when exporting a bigger image.
export function createPhoto({ draw, leave, click }) {
  const byId = (id) => document.getElementById(id)
  const canvas = byId('game'),
    bar = byId('photo')
  const touches = new Map()
  let active = false,
    dirty = false,
    returning = false,
    yaw = 0,
    pitch = 0.61,
    zoom = 1,
    pinch = 0
  let capturing = false,
    timeout
  function adjust(dx, dy, factor = 1) {
    yaw += dx
    pitch = clamp(pitch + dy, 0.055, 1.46)
    zoom = clamp(zoom * factor, 0.61, 1.88)
    dirty = true
  }
  function show(elevation) {
    active = dirty = true
    yaw = 0
    pitch = elevation
    zoom = 1
    bar.hidden = false
    bar.classList.remove('clean')
    byId('photoStatus').textContent = ''
  }
  function close() {
    active = false
    bar.hidden = true
    touches.clear()
    clearTimeout(timeout)
    leave()
  }
  function status(text) {
    byId('photoStatus').textContent = text
    clearTimeout(timeout)
    timeout = setTimeout(() => (byId('photoStatus').textContent = ''), 1900)
  }
  function capture() {
    if (capturing) return
    capturing = true
    click()
    const onImage = (blob) => {
      capturing = false
      if (!blob) {
        status('Capture failed')
        return
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'FLOP.png'
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      status('Photo captured')
    }
    try {
      draw({ yaw, pitch, zoom }, onImage)
    } catch {
      onImage(null)
    }
    dirty = true
  }
  function act(id, fn) {
    byId(id).onclick = (e) => {
      fn()
      if (e.detail) byId(id).blur()
    }
  }
  act('photoExit', close)
  act('photoSave', capture)
  act('photoMinus', () => adjust(0, 0, 0.87))
  act('photoPlus', () => adjust(0, 0, 1 / 0.87))
  act('photoClean', () => bar.classList.toggle('clean'))
  function gap() {
    const [a, b] = touches.values()
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!active || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    returning = bar.classList.contains('clean') && touches.size === 0
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.size === 2) pinch = gap()
  })
  canvas.addEventListener('pointermove', (e) => {
    const p = touches.get(e.pointerId)
    if (!active || !p) return
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    p.x = e.clientX
    p.y = e.clientY
    if (dx || dy) returning = false
    if (touches.size === 2) {
      const next = gap()
      adjust(0, 0, next / pinch)
      pinch = next
    } else if (touches.size === 1) adjust((-dx * 5) / innerWidth, (dy * 2.45) / innerHeight)
  })
  const release = (e) => {
    if (!touches.delete(e.pointerId)) return
    if (returning) bar.classList.remove('clean')
    returning = false
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!active) return
      e.preventDefault()
      adjust(0, 0, Math.exp(-e.deltaY * 0.0017))
    },
    { passive: false },
  )
  function key(e) {
    if (e.code === 'Escape' || e.code === 'KeyV') close()
    if (e.code === 'KeyH') bar.classList.toggle('clean')
    if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) capture()
    if (e.code === 'Equal' || e.code === 'NumpadAdd') adjust(0, 0, 1.09)
    if (e.code === 'Minus' || e.code === 'NumpadSubtract') adjust(0, 0, 1 / 1.09)
    if (e.code === 'ArrowLeft') adjust(-0.095, 0)
    if (e.code === 'ArrowRight') adjust(0.095, 0)
    if (e.code === 'ArrowDown') adjust(0, -0.064)
    if (e.code === 'ArrowUp') adjust(0, 0.064)
  }
  function render(resized) {
    if (active && (resized || dirty)) {
      draw({ yaw, pitch, zoom })
      dirty = false
    }
  }
  return { show, close, render, capture, key, adjust }
}
