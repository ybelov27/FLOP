import { targetYaw, flightRoll } from './pose.js'
import { makePacer } from './pacer.js'
import { ripples } from './ripples.js'
import { loadAsset } from './assets.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { lens } from './light.js'
import { deck, hook, loadFixtures } from './fixtures.js'
import { preloadProps } from './props.js'
import { buildWorld, loadScenery } from './world.js'
import { effects } from './fx.js'
import { power, clamp } from './sim.js'

const PI = Math.PI,
  V = T.Vector3,
  lerp = T.MathUtils.lerp
const ease = (x) => {
  x = clamp(x, 0, 1)
  return x * x * (3 - 2 * x)
}
const mix = (a, b, k) => a + (b - a) * k
function rig(model) {
  const wave = { value: 0 },
    amt = { value: 0 }
  model.traverse((m) => {
    if (!m.isMesh) return
    m.castShadow = m.receiveShadow = true
    const skin = (shader) => {
      shader.uniforms.phase = wave
      shader.uniforms.bend = amt
      shader.vertexShader =
        'uniform float phase, bend;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
      vec3 transformed=vec3(position);
      float tail=smoothstep(-.47,1.05,position.z);
      transformed.x+=sin(phase-position.z*3.4)*bend*tail;
      transformed.z-=tail*bend*.12;
      transformed.y+=tail*cos(phase-position.z*3.4)*bend*.17;
      `,
        )
    }
    m.material.forceSinglePass = true
    m.material.onBeforeCompile = skin
    m.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
    m.customDepthMaterial.onBeforeCompile = skin
  })
  model.rotation.order = 'YXZ'
  return { model, wave, amt }
}
export async function createStage(canvas, quality) {
  const graphics = lens(canvas),
    { scene, camera, light, resize, render } = graphics
  resize(quality)
  const loader = new GLTFLoader()
  const load = async (name) => (await loadAsset(loader, './models/' + name + '.glb')).scene
  const [salmon, goldfish, koi, chef] = await Promise.all([
    load('salmon'),
    load('fish'),
    load('koi'),
    load('chef'),
    preloadProps(),
    loadScenery(),
    loadFixtures(),
  ])
  const fish = [rig(salmon), rig(goldfish), rig(koi)]
  const pacer = makePacer(scene, fish)
  chef.traverse((m) => {
    if (m.isMesh) m.castShadow = m.receiveShadow = true
  })
  const bobber = hook()
  const thread = new T.Line(
    new T.BufferGeometry().setFromPoints([new V(), new V(), new V()]),
    new T.LineBasicMaterial({ color: 0xf2eee1, transparent: true, opacity: 0.92 }),
  )
  thread.frustumCulled = false
  scene.add(thread)
  const fx = effects(scene),
    wakes = ripples(scene)
  scene.add(chef, salmon, goldfish, koi, bobber)
  const worlds = new Map()
  let world,
    moveWorld,
    moveDeck,
    shake = 0,
    impact = 0,
    tail = 0,
    follow = 0,
    look = new V(),
    ang = 0,
    lastS = 0
  const pos = new V(),
    target = new V()
  function reset(g) {
    fx.clear()
    wakes.clear()
    if (world) scene.remove(world)
    light(g.chapter)
    if (!worlds.has(g.chapter)) {
      const stage = new T.Group()
      const scenery = buildWorld(stage, g.chapter, g.pads.at(-1).s)
      const pads = deck(stage, g)
      worlds.set(g.chapter, [stage, scenery, pads])
    }
    ;[world, moveWorld, moveDeck] = worlds.get(g.chapter)
    scene.add(world)
    follow = shake = impact = tail = ang = lastS = 0
  }
  function event(g, e) {
    wakes.event(g, e)
    const x = g.x,
      y = g.y + 0.14,
      z = -g.s
    if (e.type === 'jump') {
      fx.burst(x, y, z, 'water', 14)
      shake = 0.03
    }
    if (e.type === 'land') {
      impact = 0.25
      shake = 0.125
      fx.burst(x, y, z, 'water', e.p.save ? 53 : 18)
    }
    if (e.type === 'tail') {
      fx.burst(x, y, z, 'water', 36)
      tail = 0.43
      shake = 0.08
    }
    if (e.type === 'token') fx.burst(x, y + 1, z, 'gold', 43)
    if (e.type === 'smash') {
      fx.burst(e.p.x + 1, y, -e.p.s - 0.8, 'smash', 36)
      shake = 0.23
    }
    if (e.type === 'hit') {
      shake = 0.32
      fx.burst(x, y, z, 'hit', 24)
    }
    if (e.type === 'fall') {
      fx.burst(x, -3.22, z, 'water', 68)
      shake = 0.18
    }
    if (e.type === 'win') {
      fx.burst(x, y + 2, z, 'confetti', 120)
    }
  }
  function update(g, t, dt, mode, modeTime, skin, reduced, replay = null) {
    const title = mode === 'home' || mode === 'intro' || mode === 'locker',
      movie = mode === 'movie' || mode === 'end'
    const portrait = camera.aspect <= 0.9,
      ratio = camera.aspect
    const spring = 1 - Math.exp(-dt * 8)
    const motion = reduced ? 0 : 1
    shake *= Math.exp(-dt * 11)
    impact = Math.max(0, impact - dt)
    tail = Math.max(0, tail - dt)
    const shot = movie ? Math.min(modeTime, 4.45) : 0
    moveWorld(t, dt, g.s, shot)
    moveDeck(g, t, shot)
    const { model: hero, wave, amt } = fish[skin]
    fish.forEach(({ model }, i) => (model.visible = i === skin))
    const q = power(g),
      air = g.stand < 0
    wave.value += dt * (air ? 18 : g.holding ? 12 : 4)
    amt.value = air ? 0.32 : g.holding ? 0.13 + 0.18 * q : 0.052
    hero.scale.set(1, 1 - impact * 0.8, 1 - 0.16 * q)
    const ground = [0.155, 0.405, 0.211][skin]
    const pitch = air ? Math.atan2(g.vy, Math.hypot(g.vs, g.vx) + 3) * 0.84 : 0
    const side = skin === 1 ? 0.73 : 1.34
    const roll = air ? flightRoll(g, skin) : side - 0.87 * q
    const pressed = [0.245, 0.4, 0.237][skin]
    const yaw = targetYaw(g)
    ang += Math.atan2(Math.sin(yaw - ang), Math.cos(yaw - ang)) * (1 - Math.exp(-dt * 17))
    hero.position.set(
      g.x,
      g.y + ground + (air ? 0.15 : q * (pressed - ground)) + 0.015 * Math.sin(6 * t),
      -g.s,
    )
    hero.rotation.set(pitch, ang, roll + (tail > 0 ? 2 * PI * ease(tail / 0.43) : 0), 'YXZ')
    chef.visible = false
    bobber.visible = false
    thread.visible = false
    let fov = 51,
      offsetX = 0,
      offsetY = 0,
      focus = 0
    if (title) {
      const intro = mode === 'intro',
        locker = mode === 'locker'
      const pan = Math.sin(t * 0.41) * (locker ? 0.13 : 0.045) * motion
      const angle = 0.93 + pan
      const radius = portrait ? 3.45 : 3.38
      const h = [0.206, 0.48, 0.263][skin]
      hero.rotation.set(0.013, 2.78 + pan * 0.8, skin === 1 ? -0.21 : -0.66 + 0.04 * Math.sin(t * 2), 'YXZ')
      hero.position.set(0, h - 0.003 + 0.008 * Math.sin(t * 4), 0)
      hero.scale.setScalar(1.14)
      amt.value = 0.061
      pos.set(radius * Math.sin(angle), skin === 1 ? 1.39 : 1.56, radius * Math.cos(angle))
      target.set(0, h, 0)
      fov = portrait
        ? (2 * Math.atan(1.41 / ratio / 3.6) * 180) / PI
        : clamp((2 * Math.atan(2.57 / ratio / 3.6) * 180) / PI, 26, 53)
      offsetX = portrait ? 0 : -0.193
      offsetY = portrait ? (intro || locker ? 0.23 : 0.011) : -0.012
      if (locker) {
        offsetX = portrait ? 0 : -0.21
        offsetY = portrait ? 0.214 : 0
        fov = portrait
          ? (2 * Math.atan(1.54 / ratio / 3.6) * 180) / PI
          : clamp((2 * Math.atan(2.54 / ratio / 3.6) * 180) / PI, 21, 74)
      }
      if (intro) {
        chef.visible = g.chapter === 0
        chef.position.set(-3.35, -1.93, -3.78)
        chef.rotation.set(0, 0.85, 0.04 * Math.sin(t * 3))
        chef.scale.setScalar(1.8)
        if (chef.visible) {
          target.y = 0.9
          pos.y = 1.25
          fov += 12
          offsetY = portrait ? 0.24 : 0
        }
      }
      camera.position.copy(pos)
      look.copy(target)
      camera.fov = fov
      ang = hero.rotation.y
      focus = pos.distanceTo(hero.position)
    } else if (movie) {
      const s = g.pads.at(-1).s,
        final = g.chapter === 2
      const a = modeTime
      const landing = 1 - ease(a / 1.05)
      hero.rotation.set(0.06 * Math.sin(t * 5), 2.69, -side * 0.55, 'YXZ')
      hero.position.set(g.x * landing, ground + 0.08 + g.y, -s + pClamp(g.s, s) * landing)
      const waterline = -3.48
      if (final) {
        const jump = ease((a - 0.65) / 1.1)
        const pull = ease((a - 4.3) / 0.83)
        const bob = Math.sin(t * 4) * 0.049
        hero.position.set(
          lerp(0, 4.95, 1 - (1 - jump) ** 2) + pull * 1.1,
          lerp(0.34, waterline + 0.13, jump * jump) + Math.sin(jump * PI) * 1.88 + bob,
          -s + 0.35,
        )
        hero.rotation.set(0.6 * Math.sin(jump * PI * 2), -1.33 + pull * 0.32, 0.02, 'YXZ')
        amt.value = 0.19 + pull * 0.11
        bobber.visible = a > 1.75 && a < 5.12
        bobber.position.set(
          6.02 + pull,
          waterline + 0.19 + bob + 4 * (1 - ease((a - 2.28) / 0.82)),
          -s + 0.55,
        )
        chef.visible = true
        chef.scale.setScalar(1)
        chef.position.set(
          2.3 + pull * 4,
          0.04 + pull * (waterline - 2.85) + Math.sin(PI * pull) * 2.3,
          -s - 1,
        )
        chef.rotation.set(0, 1.06, -pull * 2.8)
        thread.visible = bobber.visible
        if (thread.visible) {
          const point = thread.geometry.attributes.position
          const hand = chef.localToWorld(new V(-0.969, 2.14, 0.02))
          const x = hand.x,
            y = hand.y
          point.setXYZ(0, x, y, hand.z)
          point.setXYZ(
            1,
            (bobber.position.x + x) / 2,
            (bobber.position.y + 1 + y) / 2 - 0.43 * (1 - pull),
            -s + 0.175,
          )
          point.setXYZ(2, bobber.position.x, bobber.position.y + 1, -s + 0.55)
          point.needsUpdate = true
        }
        if (a >= 1.68 && a - dt < 1.68) fx.burst(5, -3.29, -s + 0.26, 'water', 80)
        if (a >= 5 && a - dt < 5) fx.burst(6.2, -3.3, -s - 1, 'water', 135)
        const crane = ease((a - 0.6) / 1.4)
        const reveal = ease((a - 2.7) / 0.83) - ease((a - 5.35) / 1.05)
        pos.set(8.8 + reveal * 2.7, lerp(2.45, -1.98, crane) + reveal * 2.8, -s + 5.8 + 4 * reveal)
        target.set(lerp(1.35, 5.45, crane) - reveal * 1.5, lerp(1.42, -2.91, crane) + reveal * 2.84, -s)
        fov = portrait ? 68 : Math.min(66, 46 + Math.max(ratio - 1.84, 0) * 19)
      } else {
        const shot = Math.min(a, 4.45)
        const market = g.chapter === 1
        const drift = shot * shot * (market ? 0.49 : 0.57)
        const bend = market ? 0 : 0.47 * Math.sin(shot * 1.7) * Math.min(1, shot)
        const reveal = ease((shot - 0.18) / 2.46)
        hero.position.x += bend
        hero.position.z -= drift
        hero.position.y += 0.19 * Math.pow(Math.sin(12 * shot), 8)
        amt.value = 0.25
        pos.set(2.7 + reveal * 2.2, g.y + 1.78 + reveal * 1.05, -s + 3.32 + reveal * 3.5 - drift * 0.62)
        target.set(bend, g.y + 0.38 - reveal * 1.39, -s - drift)
        fov = portrait ? 75 : 39 + reveal * 10
      }
      camera.position.lerp(pos, spring * 0.64)
      look.lerp(target, spring * 0.64)
      camera.fov = mix(camera.fov, fov, spring)
    } else {
      const fast = Math.hypot(g.vx, g.vs)
      const hardCut = modeTime < 0.05 || Math.abs(lastS - g.s) > 8
      const padY = g.pads[g.stand]?.y ?? 0.4
      follow = mix(follow, padY, 1 - Math.exp(-dt * 4))
      const lift = clamp(g.y - follow, 0, 5)
      const ahead = g.holding ? Math.sin(g.aim) * 2.3 : 0
      const dist = portrait ? 6.98 : 5.15
      pos.set(
        g.x * 0.82 + ahead * 0.34 + (g.holding ? (portrait ? 1.05 : 2.28) : 0),
        follow + (portrait ? 5.86 : 4.71) + lift * 0.4 + motion * Math.sin(t * 3.8) * 0.018,
        -g.s + dist,
      )
      target.set(g.x * 0.69 + ahead, follow + 0.16 + lift * 0.33, -g.s - (portrait ? 3.1 : 3.65))
      // Track a missed landing down to the waterline instead of leaving
      // the splash off-screen below the flight camera.
      const dive = clamp(-g.y / 3.4, 0, 1)
      pos.x = mix(pos.x, g.x, dive)
      target.x = mix(target.x, g.x, dive)
      pos.z = -g.s + dist * (1 - 0.7 * dive * motion)
      target.z = -g.s - (portrait ? 3.1 : 3.65) * (1 - 0.63 * dive)
      target.y -= 3.65 * dive
      const smooth = hardCut ? 1 : 1 - Math.exp(-dt * 9)
      camera.position.lerp(pos, smooth)
      look.lerp(target, smooth)
      camera.position.x += motion * shake * (Math.random() - 0.5)
      camera.position.y += motion * shake * (Math.random() - 0.5)
      fov = (portrait ? 66 : 52) + motion * (clamp(fast - 4, 0, 10) * 0.5 + tail * 8)
      camera.fov = mix(camera.fov, fov, smooth)
    }
    lastS = g.s
    camera.lookAt(look)
    if (offsetX || offsetY)
      camera.setViewOffset(
        innerWidth,
        innerHeight,
        offsetX * innerWidth,
        offsetY * innerHeight,
        innerWidth,
        innerHeight,
      )
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
    fx.update(g, t, dt, mode === 'play', hero.rotation.y)
    pacer.update(g, replay)
    if (movie) {
      fx.shadow.visible = !g.chapter || g.chapter === 1
      fx.shadow.position.copy(hero.position)
      fx.shadow.position.y = g.y + 0.052
      fx.shadow.material.opacity = 0.78
    }
    wakes.update(g, t, dt, movie ? modeTime : 0)
    render(g.s, focus)
  }
  // Save and restore the gameplay lens. The frozen subjects, water and light
  // source stay in world space while the player orbits them.
  const previousCamera = new T.PerspectiveCamera()
  function photograph(g, skin, quality, pose, t, onImage) {
    moveWorld(t, 0, 0, 0)
    moveDeck(g, t, 0, true)
    previousCamera.copy(camera)
    const hero = fish[skin].model
    const anchor = hero.position
    const theta = hero.rotation.y + PI / 2 + 0.29 + pose.yaw
    const distance = 3.32
    const radius = distance * Math.cos(pose.pitch)
    try {
      if (onImage) resize('native', true)
      camera.position.set(
        anchor.x + radius * Math.sin(theta),
        anchor.y + distance * Math.sin(pose.pitch),
        anchor.z + radius * Math.cos(theta),
      )
      camera.clearViewOffset()
      camera.fov = (2 * Math.atan(1.62 / (Math.min(camera.aspect, 1.72) * distance * pose.zoom)) * 180) / PI
      camera.lookAt(anchor)
      camera.updateProjectionMatrix()
      fx.hideGuide()
      pacer.hide()
      render(g.s, distance)
      if (onImage) canvas.toBlob(onImage, 'image/png')
    } finally {
      if (onImage) resize(quality)
      camera.copy(previousCamera)
    }
  }
  return {
    reset,
    update,
    event,
    resize,
    photograph,
    prepare: graphics.prepare,
    rebuildLighting: graphics.rebuildLighting,
  }
}
function pClamp(a, b) {
  return clamp(b - a, -3, 3)
}
