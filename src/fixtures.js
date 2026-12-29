import { addSupport } from './supports.js'
import { loadAsset } from './assets.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { ocean, water } from './light.js'
import { hazard, hasHazard, px } from './sim.js'
import { chapters } from './story.js'
import { modelGroup } from './world.js'
import { platform, ferryDeck } from './props.js'
const PI = Math.PI
const cream = 0xfff2ca,
  ink = 0x133345,
  red = 0xf1371c,
  gold = 0xffad0e,
  steel = 0xacc4cf
function solid(g, geo, c, x, y, z, options = {}) {
  const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: c, roughness: 0.34, ...options }))
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  g.add(m)
  return m
}
function ball(g, x, y, z, w, h, d, c) {
  const m = solid(g, new T.SphereGeometry(1, 18, 12), c, x, y, z)
  m.scale.set(w, h, d)
  return m
}
function box(g, x, y, z, w, h, d, c, r = 0.04, options) {
  return solid(g, new RoundedBoxGeometry(w, h, d, 2, r), c, x, y, z, options)
}
function sign(g, label, y, w, color) {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 192
  const c = canvas.getContext('2d')
  c.fillStyle = color
  c.beginPath()
  c.roundRect(0, 0, 768, 192, 34)
  c.fill()
  c.strokeStyle = '#fff6cf'
  c.lineWidth = 7
  c.beginPath()
  c.roundRect(12, 12, 744, 168, 26)
  c.stroke()
  c.fillStyle = '#fff6cf'
  c.font = '112px "Anton"'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(label, 384, 96, 690)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const m = solid(g, new T.PlaneGeometry(w, w / 4), 0xffffff, 0, y, 0.1, {
    map,
    emissive: 0xffffff,
    emissiveMap: map,
    emissiveIntensity: 0.25,
  })
  m.castShadow = false
}
function arch(g, label, w) {
  for (const s of [-1, 1]) {
    box(g, (w * s) / 2, 2.8, 0, 0.17, 5.6, 0.17, red)
    ball(g, (w * s) / 2, 5.65, 0, 0.18, 0.18, 0.18, gold)
    for (let i = 0; i < 7; i++) box(g, (w * s) / 2, 0.45 + i * 0.72, 0, 0.18, 0.32, 0.18, cream)
  }
  box(g, 0, 5, 0, w + 0.44, 1.27, 0.17, ink)
  sign(g, label, 5, 5, '#0d5959')
}
let hardware, rind, gullModel
export async function loadFixtures() {
  const assets = await Promise.all(
    ['herring_gull', 'hardware'].map((name) => loadAsset(new GLTFLoader(), './models/' + name + '.glb')),
  )
  gullModel = assets[0].scene
  hardware = assets[1].scene
  hardware.traverse((m) => {
    if (m.isMesh) m.castShadow = m.receiveShadow = true
  })
  gullModel.traverse((m) => {
    if (m.isMesh) {
      m.castShadow = m.receiveShadow = true
      m.material.side = T.DoubleSide
    }
  })
  const melon = document.createElement('canvas')
  melon.width = 1024
  melon.height = 512
  const c = melon.getContext('2d'),
    pixels = c.createImageData(1024, 512)
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 1024; x++) {
      const i = (y * 1024 + x) * 4
      const streak = Math.cos(
        (x / 1024) * PI * 24 +
          Math.sin(y * 0.057 + 0.02454 * x) * 0.56 +
          0.45 * Math.sin(y * 0.25 + 0.092 * x) +
          Math.random() * 0.54,
      )
      const v =
        (0.68 + 0.27 * Math.sin(x * 0.11 + y * 0.12) + 0.17 * Math.random()) * (streak > 0.16 ? 0.23 : 1)
      pixels.data.set([23 + 107 * v, 56 + 116 * v, 23 + 35 * v, 255], i)
    }
  c.putImageData(pixels, 0, 0)
  rind = new T.CanvasTexture(melon)
  rind.colorSpace = T.SRGBColorSpace
}
function medal(g) {
  g.add(hardware.getObjectByName('Medal').clone())
}
function dishes(g) {
  const profile = [
    [0, 0.011],
    [0.3, 0.011],
    [0.315, 0],
    [0.34, 0.002],
    [0.348, 0.019],
    [0.467, 0.034],
    [0.589, 0.093],
    [0.613, 0.115],
    [0.611, 0.137],
    [0.595, 0.144],
    [0.581, 0.14],
    [0.471, 0.084],
    [0.35, 0.059],
    [0, 0.059],
  ]
  const ceramic = new T.LatheGeometry(
    profile.map(([x, y]) => new T.Vector2(x, y)),
    40,
  )
  for (let i = 0; i < 5; i++) {
    const m = solid(g, ceramic, 0xe5e4da, 0, 0.087 * i, 0, { roughness: 0.16 })
    m.rotation.z = Math.sin(i) * 0.041
    const rim = solid(g, new T.TorusGeometry(0.596, 0.007, 5, 42), 0x2d526a, 0, 0.14 + 0.087 * i, 0)
    rim.rotation.set(PI / 2, Math.sin(i) * 0.041, 0)
  }
}
function knife(g) {
  g.add(hardware.getObjectByName('Cleaver').clone())
}
function melon(g) {
  const m = solid(g, new T.SphereGeometry(0.71, 48, 28), 0xffffff, 0, 0, 0, {
    map: rind,
    bumpMap: rind,
    bumpScale: 0.013,
    roughness: 0.41,
  })
  m.scale.z = 1.14
  ball(g, 0, 0, 0.8, 0.05, 0.046, 0.027, 0x7c6426)
}
function gull(g) {
  g.add(gullModel.clone())
}
function transport(i, p) {
  const root = new T.Group()
  if (i === 0) {
    const cart = modelGroup('cart')
    cart.position.y = -3.88
    cart.scale.set(1.49, 1.15, 2.67)
    root.add(cart)
    const steel = { roughness: 0.23, metalness: 0.85 }
    box(root, 0, -0.012, 0, p.w, 0.08, p.d, 0xb8bdc1, 0.038, steel)
    for (const side of [-1, 1]) {
      const stack = new T.Group()
      dishes(stack)
      stack.position.set(2.06 * side, -1.44, 1.1)
      root.add(stack)
      stack.scale.y = 1.24
    }
    const plate = new T.Group()
    root.add(plate)
    plate.position.set(0, -0.85, 2.92)
    sign(plate, 'FIN & SON', 0.36, 2.76, '#353e3c')
  } else {
    const boat = modelGroup('dory')
    boat.rotation.y = PI
    boat.scale.set(2.43, 2.96, 1.73)
    boat.position.y = -3.57
    root.add(boat)
    root.add(ferryDeck())
    for (const side of [-1, 1]) {
      box(root, side * 3.3, 0.22, 0, 0.14, 0.49, 5.7, 0xcfc7a9)
      const life = solid(root, new T.TorusGeometry(0.53, 0.132, 10, 36), 0xb6441d, side * 3.16, 0.57, 0.57)
      life.rotation.y = PI / 2
    }
  }
  return root
}
export function deck(group, g) {
  const animate = [],
    pools = [],
    pieces = []
  if (g.chapter) {
    const sea = ocean(g.chapter === 2)
    sea.position.set(0, -3.48, -56)
    group.add(sea)
    pools.push(sea)
  }
  for (const p of g.pads) {
    const root = p.event === 'end' && g.chapter !== 2 ? transport(g.chapter, p) : platform(p.kind, p.w, p.d)
    addSupport(root, p, g.chapter)
    group.add(root)
    root.position.set(p.x, p.y, -p.s)
    pieces.push(root)
    if (p.event === 'move') animate.push((g) => (root.position.x = px(p, g.t)))
    if (p.save) {
      const pool = water(p.w - 0.56, p.d - 0.56)
      pool.position.y = 0.036
      root.add(pool)
      pools.push(pool)
      const post = new T.Group()
      root.add(post)
      post.position.set(-p.w * 0.39, 0, -p.d * 0.42)
      box(post, 0, 0.7, 0, 0.08, 1.48, 0.08, ink)
      sign(post, 'SAVE', 1.52, 1.65, '#057c81')
    }
    if (p.event === 'end') {
      const finish = new T.Group()
      root.add(finish)
      finish.position.z = -1.82
      arch(finish, chapters[g.chapter].goal, p.w * 0.84)
      animate.push((g, t, shot) => {
        finish.visible = !g.won && shot === 0
        const drift = shot * shot * (g.chapter === 0 ? 0.57 : 0.49)
        root.position.z = -p.s - (g.chapter === 2 ? 0 : drift)
        root.rotation.z = g.chapter === 1 ? Math.sin(t * 2) * 0.013 : 0
        if (g.chapter === 0) root.position.x = 0.47 * Math.sin(shot * 1.7) * Math.min(1, shot)
      })
    }
    if (!p.event || p.event === 'move') continue
    const a = new T.Group()
    root.add(a)
    if (p.event === 'gold') {
      medal(a)
      animate.push((g, t) => {
        a.visible = !g.tokens.has(p.i)
        a.position.y = 1.2 + Math.sin(t * 3.2) * 0.12
        a.rotation.y = 0.61 * Math.sin(t * 2)
        a.rotation.x = -0.16
      })
    }
    if (p.event === 'crash') {
      dishes(a)
      a.position.set(p.w * 0.255, 0, -p.d * 0.205)
      animate.push((g) => (a.visible = !g.broken.has(p.i)))
    }
    if (hasHazard(p)) {
      ;({ knife, melon, gull })[p.event](a)
      const warn = solid(root, new T.RingGeometry(0.79, 0.86, 36), red, 0, 0.052, 0, {
        emissive: red,
        emissiveIntensity: 0.55,
      })
      warn.rotation.x = -PI / 2
      warn.castShadow = false
      animate.push((g) => {
        const h = hazard(p, g.t)
        a.position.set(h.x - p.x, h.y - p.y, 0)
        if (p.event === 'melon') a.rotation.z = -a.position.x / 0.72
        if (p.event === 'gull') {
          a.rotation.y = Math.atan2(-0.2 * Math.sin(g.t * 2.5), Math.cos(g.t * 2.5))
          for (const s of [-1, 1])
            a.getObjectByName(s > 0 ? 'WingR' : 'WingL').rotation.x = s * Math.sin(g.t * 10) * 0.47
        }
        a.visible = p.i > g.furthest
        warn.position.x = a.position.x
        warn.visible = a.visible && Math.abs(a.position.x) < p.w * 0.5
      })
    }
  }
  return (g, t, shot, panorama = false) => {
    for (const pool of pools) pool.userData.time.value = t
    for (const f of animate) f(g, t, shot)
    pieces.forEach(
      (obj, i) =>
        (obj.visible =
          panorama ||
          (shot > 1 && g.chapter === 2
            ? i === pieces.length - 1
            : g.pads[i].s > g.s - 15 && g.pads[i].s < g.s + 69)),
    )
  }
}

export function hook() {
  const g = new T.Group()
  const path = new T.CatmullRomCurve3([
    new T.Vector3(0, 1, 0),
    new T.Vector3(0, 0.15, 0),
    new T.Vector3(0.13, 0, 0),
    new T.Vector3(0.32, 0.05, 0),
    new T.Vector3(0.36, 0.23, 0),
  ])
  solid(g, new T.TubeGeometry(path, 32, 0.026, 8), steel, 0, 0, 0, { metalness: 0.75 })

  ball(g, 0, 1.1, 0, 0.19, 0.25, 0.19, red)
  ball(g, 0, 1.02, 0, 0.184, 0.175, 0.184, cream)
  return g
}
