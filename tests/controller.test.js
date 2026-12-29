import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeController } from '../src/controller.js'

const neutral = { x: 0, y: 0 }

function device(index = 1) {
  return {
    mapping: 'standard',
    connected: true,
    index,
    id: 'Pad ' + index,
    axes: [0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  }
}

function setup(play = false) {
  const pad = device()
  const events = []
  const api = { pads: [null, pad], focused: true, playing: play, time: 0 }
  const input = makeController(
    {
      playing: () => api.playing,
      activity: () => events.push('active'),
      confirm: (down) => events.push(down ? 'down' : 'up'),
      retry: () => events.push('retry'),
      start: () => events.push('start'),
      back: () => events.push('back'),
      disconnect: () => events.push('disconnect'),
      navigate: (x, y) => events.push([x, y]),
    },
    { read: () => api.pads, focused: () => api.focused, now: () => api.time },
  )
  const poll = (ms = 16) => {
    api.time += ms
    return input.poll()
  }
  const press = (...buttons) => {
    pad.buttons.forEach((b, i) => (b.pressed = buttons.includes(i)))
    return poll()
  }
  const actions = () => events.filter((event) => event !== 'active')
  return { pad, poll, press, input, events, actions, api }
}

test('idle pad, right stick and small left-stick drift cannot control the game', () => {
  const { pad, poll, events } = setup(true)
  pad.axes = [0.09, -0.14, 1, 1]
  assert.deepEqual(poll(), neutral)
  assert.deepEqual(poll(500), neutral)
  assert.deepEqual(events, [])
  pad.axes = [0.55, 0]
  const half = poll()
  assert.ok(half.x > 0.25 && half.x < 0.55)
  assert.equal(half.y, 0)
  pad.axes = [0, -1]
  assert.deepEqual(poll(), { x: 0, y: 1 })
  pad.axes = [1, 1]
  const diagonal = poll()
  assert.ok(diagonal.x > 0 && diagonal.y < 0)
  assert.ok(Math.hypot(diagonal.x, diagonal.y) <= 1.00001)
  assert.deepEqual(events, ['active'])
})

test('D-pad overrides stick, resolves opposing directions and follows gameplay signs', () => {
  const { pad, press, actions } = setup(true)
  pad.axes = [1, -1]
  assert.deepEqual(press(13, 14), { x: -1, y: -1 })
  assert.deepEqual(press(12, 15), { x: 1, y: 1 })
  assert.deepEqual(press(12, 13, 14, 15), neutral)
  assert.deepEqual(actions(), [])
})

test('press and release fire once, retry requires a fresh Y press in play', () => {
  const { api, press, poll, actions } = setup()
  press(3)
  api.playing = true
  poll(1000)
  press()
  press(0)
  poll(1000)
  press()
  press(3)
  poll(1000)
  press()
  press(1)
  poll()
  press()
  press(9)
  poll()
  assert.deepEqual(actions(), ['down', 'up', 'retry', 'back', 'start'])
})

test('menu navigation has axis hysteresis, bounded repeat and no diagonal double selection', () => {
  const { pad, poll, press, actions } = setup()
  pad.axes = [0, 1]
  assert.deepEqual(poll(), neutral)
  pad.axes = [0, 0.47]
  poll(80)
  pad.axes = [0, 1]
  poll(80)
  assert.deepEqual(actions(), [[0, 1]])
  poll(250)
  poll(2000)
  assert.deepEqual(actions(), [
    [0, 1],
    [0, 1],
    [0, 1],
  ])
  press(14)
  press(15, 12)
  assert.deepEqual(actions().slice(3), [
    [-1, 0],
    [0, -1],
  ])
})

test('holding a gameplay direction while pausing cannot select a menu item', () => {
  const { api, pad, press, actions, poll } = setup(true)
  pad.axes = [0, -1]
  poll()
  press(9)
  api.playing = false
  poll(1000)
  press()
  assert.deepEqual(actions(), ['start'])
  pad.axes = [0, 0]
  poll()
  press(13)
  assert.deepEqual(actions(), ['start', [0, 1]])
})

test('unfocused input stays idle and held buttons must reset on return', () => {
  const { api, press, poll, actions } = setup()
  api.focused = false
  press(0)
  api.focused = true
  poll()
  press()
  assert.deepEqual(actions(), [])
  press(0)
  press()
  assert.deepEqual(actions(), ['down', 'up'])
})

test('only the active standard device can trigger requests, removal cancels without a phantom release', () => {
  const { api, press, actions, poll } = setup(true)
  const other = device(0)
  other.mapping = ''
  other.buttons[1].pressed = true
  api.pads[0] = other
  poll()
  other.mapping = 'standard'
  other.buttons[1].pressed = false
  press(0)
  other.buttons[1].pressed = true
  poll()
  api.pads[1] = null
  assert.deepEqual(poll(), neutral)
  assert.deepEqual(actions(), ['down', 'disconnect'])
  api.pads = []
  assert.deepEqual(poll(), neutral)
  assert.deepEqual(actions(), ['down', 'disconnect'])
})

test('unsupported and restricted browsers return neutral without interrupting the game loop', () => {
  const input = makeController(
    {},
    {
      read: () => {
        throw new Error('Access blocked')
      },
    },
  )
  assert.deepEqual(input.poll(), neutral)
  input.rumble('win')
  const empty = makeController({}, { read: () => null })
  assert.deepEqual(empty.poll(), neutral)
})

test('rumble uses the current device, avoids overriding a highlight, and tolerates API failures', async () => {
  const { pad, press, input, poll } = setup(true)
  const calls = []
  pad.vibrationActuator = { playEffect: (effect, options) => calls.push({ effect, ...options }) }
  input.rumble('win')
  press(0)
  input.rumble('unknown')
  input.rumble('win')
  input.rumble('land')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].effect, 'dual-rumble')
  assert.ok(calls[0].strongMagnitude > 0 && calls[0].strongMagnitude <= 1)
  assert.ok(calls[0].duration > 0 && calls[0].duration <= 300)
  poll(500)
  pad.vibrationActuator.playEffect = () => Promise.reject(new Error('Unsupported haptics'))
  input.rumble('hit')
  poll(500)
  pad.vibrationActuator.playEffect = () => {
    throw new Error('Disconnected')
  }
  input.rumble('save')
  await new Promise((resolve) => setImmediate(resolve))
})
