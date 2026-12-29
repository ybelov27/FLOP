import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// The route runs down the negative Z axis. Set pieces sit outside the collision
// corridor. Repeated details share one instanced draw per shape and finish.
const PI = Math.PI
const TAU = PI * 2
const sides = [-1, 1]
const ivory = 0xffeed0, ink = 0x152f40, vermilion = 0xd83923, gold = 0xf9bb5d
const colors = [0xee6345, 0xffbb33, 0x1da698, 0x4178bc, 0xffead4]

function randomSequence(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function canvas(w, h, draw) {
  if (typeof document === 'undefined') return null
  const surface = document.createElement('canvas')
  surface.width = w
  surface.height = h
  draw(surface.getContext('2d'), w, h)
  const texture = new T.CanvasTexture(surface)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

function surfaceMap(kind) {
  const rng = randomSequence(81)
  return canvas(512, 512, (ctx, w, h) => {
    const image = ctx.createImageData(w, h)
    const phase = rng() * TAU
    for (let y = 0; y < h; y++) {
      const slub = rng() * 10
      for (let x = 0; x < w; x++) {
        const u = x / w * TAU, v = y / h * TAU
        const bend = Math.sin(u * 2 + Math.sin(v * 3)) * .04 + Math.sin(u * 4 - v) * .016
        const vein = Math.sin(27 * (v + bend) + phase + Math.sin(u + v * 8))
        let value = kind === 'wood'
          ? 218 + vein * 11 + Math.cos(v * 7 + u + bend) * 7 + rng() * 21 - slub
          : 229 + Math.sin(7 * v + Math.cos(5 * u)) * 3 + rng() * 25
        if (kind === 'tile') {
          if (x % 64 < 2 || y % 64 < 2) value = 106
          else if (x % 64 < 4 || y % 64 < 4) value = 255
          else value -= 12 * Math.sin(7 * Math.floor(y / 64) + 18 * Math.floor(x / 64))
        }
        const i = (y * w + x) * 4
        image.data[i] = image.data[i + 1] = image.data[i + 2] = value
        image.data[i + 3] = 255
      }
    }
    ctx.putImageData(image, 0, 0)
  })
}

function makeStage(group, chapter, length) {
  const rng = randomSequence(965 + chapter)
  const frame = new T.Object3D()
  const midpoint = new T.Vector3(), axis = new T.Vector3(), up = new T.Vector3(0, 1, 0)
  const clock = { value: 0 }
  const animate = []
  const batches = new Map()
  const standard = (opts = {}) => new T.MeshStandardMaterial({ roughness: .73, ...opts })
  const textured = (kind, roughness, bumpScale, extra = {}) => {
    const map = surfaceMap(kind)
    return standard({ map, bumpMap: map, roughnessMap: map, bumpScale, roughness, ...extra })
  }
  const materials = {
    paint: standard(),
    wax: standard({ roughness: .27, metalness: .08 }),
    wood: textured('wood', .56, .022),
    plaster: textured('wall', .98, .022),
    gold: standard({ roughness: .31, metalness: .58 }),
    iron: standard({ roughness: .39, metalness: .41 }),
    glow: standard({ emissive: 0xffb34d, emissiveIntensity: .94 }),
    glass: standard({ roughness: .18, metalness: .15, emissive: 0x163343, emissiveIntensity: .28 }),
    textile: standard({ side: T.DoubleSide }),
    leaf: standard({ side: T.DoubleSide, roughness: .65 }),
    shade: new T.MeshBasicMaterial({
      color: 0x240e08, transparent: true, opacity: .54, depthWrite: false,
      map: canvas(128, 128, ctx => {
        const wash = ctx.createRadialGradient(64, 64, 4, 64, 64, 64)
        wash.addColorStop(0, '#fff')
        wash.addColorStop(.56, '#ffffff9a')
        wash.addColorStop(1, '#ffffff00')
        ctx.fillStyle = wash
        ctx.fillRect(0, 0, 128, 128)
      }),
    }),
  }
  materials.lampPool = new T.MeshBasicMaterial({
    map: materials.shade.map, color: 0xff8d36, transparent: true, opacity: .27,
    blending: T.AdditiveBlending, depthWrite: false,
  })
  materials.contact = new T.MeshBasicMaterial({
    transparent: true, depthWrite: false, opacity: .55,
    map: canvas(128, 16, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0)
      g.addColorStop(0, '#fff0')
      g.addColorStop(.68, '#ffffff74')
      g.addColorStop(1, '#fff')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
    }),
  })

  const pennant = new T.BufferGeometry()
  pennant.setAttribute('position', new T.Float32BufferAttribute([-.5, 0, 0, 0, -1, 0, .5, 0, 0], 3))
  pennant.computeVertexNormals()
  const shapes = {
    cube: new T.BoxGeometry(),
    ball: new T.SphereGeometry(1, 10, 6),
    porcelain: new T.SphereGeometry(1, 20, 13),
    berry: new T.IcosahedronGeometry(1),
    stone: new T.DodecahedronGeometry(1),
    column: new T.CylinderGeometry(1, 1, 1, 14),
    rod: new T.CylinderGeometry(1, 1, 1, 7),
    taper: new T.CylinderGeometry(.7, 1, 1, 11),
    cone: new T.ConeGeometry(1, 1, 16),
    ring: new T.TorusGeometry(1, .087, 7, 32),
    tube: new T.TorusGeometry(1, .22, 8, 24),
    plane: new T.PlaneGeometry(),
    pennant,
  }
  if (chapter > 0) {
    materials.deck = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .42, vertexColors: true })
    shapes.umbrella = patch(4, 4, (u, v) => {
      const a = u * PI / 4
      return [Math.cos(a) * v, 1 - v * v - .14 * v * Math.sin(PI * u), Math.sin(a) * v]
    })
  }
  materials.textile.onBeforeCompile = shader => {
    shader.uniforms.uClock = clock
    shader.vertexShader = 'uniform float uClock;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float phase = instanceMatrix[3].x + instanceMatrix[3].z * 0.62;
       transformed.z += sin(3.5 * uClock + phase + position.y * 2.4) * 0.18 * abs(position.y);
       transformed.x += cos(3.0 * uClock + phase) * 0.08 * abs(position.y);`,
    )
  }

  function store(shape, finish, tint) {
    const key = shape + '/' + finish
    let batch = batches.get(key)
    if (!batch) {
      batch = { shape, finish, transforms: [], tints: [] }
      batches.set(key, batch)
    }
    frame.updateMatrix()
    batch.transforms.push(frame.matrix.clone())
    batch.tints.push(tint)
  }
  function put(shape, finish, tint, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    frame.position.set(x, y, z)
    frame.scale.set(w, h, d)
    frame.rotation.set(rx, ry, rz, 'YXZ')
    store(shape, finish, tint)
  }
  const box = (...a) => put('cube', ...a)
  const orb = (...a) => put('ball', ...a)
  const tube = (finish, tint, x, y, z, r, h, rx = 0, ry = 0, rz = 0) =>
    put(r < .2 ? 'rod' : 'column', finish, tint, x, y, z, r, h, r, rx, ry, rz)
  function line(finish, tint, a, b, width, shape = 'rod', depth = width) {
    midpoint.set(...a)
    axis.set(...b).sub(midpoint)
    frame.position.copy(midpoint).addScaledVector(axis, .5)
    frame.scale.set(width, axis.length(), depth)
    frame.quaternion.setFromUnitVectors(up, axis.normalize())
    store(shape, finish, tint)
  }
  const shadow = (x, y, z, w, d) => put('plane', 'shade', 0xffffff, x, y + .007, z, w, d, 1, -PI / 2)
  function flush(target = group) {
    const color = new T.Color()
    for (const { shape, finish, transforms, tints } of batches.values()) {
      const mesh = new T.InstancedMesh(shapes[shape], materials[finish], transforms.length)
      mesh.name = 'Scenery ' + finish + ' ' + shape
      for (let i = 0; i < transforms.length; i++) {
        mesh.setMatrixAt(i, transforms[i])
        mesh.setColorAt(i, color.setHex(tints[i]))
      }
      mesh.castShadow = ['paint', 'wax', 'wood', 'iron', 'textile', 'foliage', 'deck', 'walnut', 'alloy', 'enamel', 'metalSheet', 'veneer', 'chrome'].includes(finish)
      mesh.receiveShadow = !['glow', 'shade', 'frosted', 'contact', 'lampPool', 'bulb'].includes(finish)
      mesh.matrixAutoUpdate = false
      target.add(mesh)
    }
    batches.clear()
  }
  function rig(x, y, z, draw, update) {
    flush()
    const pivot = new T.Group()
    pivot.position.set(x, y, z)
    draw()
    flush(pivot)
    group.add(pivot)
    animate.push((t, dt) => update(pivot, t, dt))
  }
  return { group, length, rng, shapes, materials, animate, put, box, orb, line, tube, shadow, rig, flush, clock }
}

function wire(stage, a, b, sag, count, hanging) {
  let previous = a
  for (let i = 1; i <= count; i++) {
    const t = i / count
    const p = a.map((v, j) => v + (b[j] - v) * t)
    p[1] -= 4 * t * (1 - t) * sag
    stage.line('iron', 0x293444, previous, p, .026)
    if (i < count) hanging(...p, i)
    previous = p
  }
}

function bunting(stage, a, b, sag, count) {
  const yaw = Math.atan2(a[2] - b[2], b[0] - a[0])
  wire(stage, a, b, sag, count, (x, y, z, i) => {
    stage.put('pennant', 'textile', colors[(i + count) % 5], x, y, z, .88, 1.09, 1, 0, yaw, .05 * Math.sin(i))
  })
}

function steam({ group, animate }, origin) {
  if (!origin.length) return
  const count = origin.length * 9
  const positions = new Float32Array(count * 3)
  const fog = new T.BufferGeometry()
  fog.setAttribute('position', new T.BufferAttribute(positions, 3))
  const material = new T.PointsMaterial({
    color: 0xfff6df, size: 1.16, transparent: true, opacity: .181,
    depthWrite: false, blending: T.AdditiveBlending,
    map: canvas(64, 64, ctx => {
      const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
      gradient.addColorStop(0, '#ffffff')
      gradient.addColorStop(1, '#ffffff00')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, 64, 64)
    }),
  })
  const cloud = new T.Points(fog, material)
  cloud.frustumCulled = false
  cloud.name = 'Steaming kettles'
  group.add(cloud)
  animate.push(t => {
    for (let i = 0; i < count; i++) {
      const p = origin[Math.floor(i / 9)]
      const age = (t * .31 + i / 9) % 1
      positions[i * 3] = p[0] + Math.sin(6 * i + 3 * age) * (.1 + age * .68)
      positions[i * 3 + 1] = p[1] + age * 2.6
      positions[i * 3 + 2] = p[2] + Math.cos(4 * i + 5 * age) * (.12 + age * .6)
    }
    fog.attributes.position.needsUpdate = true
  })
}


// All Blender modules are authored facing +Z with zero at their support plane.
// Browser-side instancing lets the game reuse them without cloning geometry.
const scenery = { models: new Map(), finishes: {} }
let ready
export function loadScenery() {
  if (!ready) ready = loadKitchen()
  return ready
}

async function loadKitchen() {
  const loader = new T.TextureLoader()
  async function surface(name, metalness, strength) {
    const maps = await Promise.all(['', '-n', '-r'].map(s => loader.loadAsync('./models/world/' + name + s + '.webp')))
    for (const texture of maps) {
      texture.wrapS = texture.wrapT = T.RepeatWrapping
      texture.anisotropy = 8
    }
    const [map, normalMap, roughnessMap] = maps
    map.colorSpace = T.SRGBColorSpace
    return new T.MeshStandardMaterial({
      metalness, roughness: 1, map, normalMap, roughnessMap,
      normalScale: new T.Vector2(strength, strength),
    })
  }
  const [library, alloy, walnut, glaze, quarry] = await Promise.all([
    new GLTFLoader().loadAsync('./models/world-kitchen.glb'),
    surface('alloy', .82, .74), surface('walnut', .02, .86),
    surface('glaze', .02, .76), surface('quarry', .03, .73),
  ])
  const finishes = scenery.finishes
  Object.assign(finishes, { alloy, walnut, glaze, quarry })
  for (const model of library.scene.children) {
    const parts = []
    model.traverse(mesh => {
      if (!mesh.isMesh) return
      const name = mesh.material.name
      const material = finishes[name] ?? mesh.material
      material.color.setHex(0xffffff)
      material.name = 'Kitchen / ' + name
      material.vertexColors = true
      if (name === 'bulb') {
        material.emissive.setHex(0xffba66)
        material.emissiveIntensity = 2.1
      }
      finishes[name] = material
      parts.push({ shape: 'kitchen-' + model.name + '-' + name, finish: name, geometry: mesh.geometry })
    })
    scenery.models.set(model.name, parts)
  }
}

function installKitchen(stage) {
  const { materials, shapes, put } = stage
  Object.assign(materials, scenery.finishes)
  for (const parts of scenery.models.values()) {
    for (const part of parts) shapes[part.shape] = part.geometry
  }
  materials.metalSheet = materials.alloy?.clone() ?? materials.iron
  materials.metalSheet.vertexColors = false
  materials.veneer = materials.walnut?.clone() ?? materials.wood
  materials.veneer.vertexColors = false
  materials.glaze ??= materials.paint
  materials.quarry ??= materials.plaster
  return (name, x, y, z, yaw = 0, size = 1, color = 0xffffff) => {
    for (const { shape, finish } of scenery.models.get(name) ?? []) {
      put(shape, finish, color, x, y, z, size, size, size, 0, yaw)
    }
  }
}

function kitchenGraphics({ materials }) {
  const frosted = canvas(768, 768, (ctx, w, h) => {
    const rng = randomSequence(4)
    const wash = ctx.createLinearGradient(0, 0, 0, h)
    wash.addColorStop(0, '#bdcfd1')
    wash.addColorStop(.57, '#ffeed0')
    wash.addColorStop(1, '#a5886b')
    ctx.fillStyle = wash
    ctx.fillRect(0, 0, w, h)
    ctx.filter = 'blur(11px)'
    for (let i = -1; i < 8; i++) {
      const x = i * 110, y = h * (.36 + .32 * rng())
      ctx.fillStyle = i % 2 ? '#75716479' : '#7f8d878e'
      ctx.fillRect(x, y, 119, h - y)
      ctx.fillRect(x + 21, y - 27, 47, 34)
      for (let j = 0; j < 8; j++) {
        ctx.fillStyle = '#404d5256'
        ctx.fillRect(x + 14, y + j * 49 + 19, 54, 19)
      }
    }
    ctx.filter = 'none'
    for (let i = -768; i < w + h; i += 24) {
      ctx.strokeStyle = '#3d393229'
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i + h, h)
      ctx.moveTo(i, 0)
      ctx.lineTo(i - h, h)
      ctx.stroke()
    }
    for (let i = 0; i < 6800; i++) {
      ctx.fillStyle = '#4b464219'
      ctx.fillRect(rng() * w, rng() * h, .54 + 2 * rng(), .6 + Math.pow(rng(), 6) * 63)
    }
    const edge = ctx.createLinearGradient(0, 0, w, 0)
    for (const p of [0, 1]) edge.addColorStop(p, '#2922198a')
    edge.addColorStop(.08, '#29221900')
    edge.addColorStop(.91, '#29221900')
    ctx.fillStyle = edge
    ctx.fillRect(0, 0, w, h)
  })
  materials.frosted = new T.MeshStandardMaterial({
    map: frosted, emissiveMap: frosted, emissive: 0xffe6bf, emissiveIntensity: 1.32, roughness: .56,
  })
  const ticket = canvas(192, 320, (ctx, w, h) => {
    const rng = randomSequence(9)
    ctx.fillStyle = '#e7dbc1'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#29241a'
    ctx.textAlign = 'center'
    ctx.font = 'bold 25px Georgia, serif'
    ctx.fillText('FIN & SON', 96, 55)
    ctx.font = 'bold 19px monospace'
    ctx.fillText('ORDER  #017', 96, 82)
    ctx.fillRect(17, 96, 156, 3)
    for (let j = 0; j < 8; j++) {
      ctx.fillRect(21, 114 + j * 19, 41 + rng() * 54, 4)
      ctx.fillRect(152, 114 + j * 19, 16, 4)
    }
    ctx.fillStyle = '#ac3121'
    ctx.font = 'bold 25px monospace'
    ctx.fillText('TO GO', 96, 298)
  })
  materials.ticket = new T.MeshStandardMaterial({ map: ticket, side: T.DoubleSide })
  const exit = canvas(512, 144, (ctx, w, h) => {
    ctx.fillStyle = '#124335'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#d8f8cc'
    ctx.textAlign = 'center'
    ctx.font = 'bold 98px sans-serif'
    ctx.fillText('EXIT  →', w / 2, 106)
  })
  materials.exit = new T.MeshStandardMaterial({ map: exit, emissiveMap: exit, emissive: 0xc7f6be, emissiveIntensity: .87 })
}

function restaurantShell(stage, count) {
  const { box, put, line, tube, length } = stage
  const end = -length - 15
  for (let i = 0; i <= count; i++) {
    const z = 8 - i * 8
    for (let j = -1; j <= 1; j++) {
      put('plane', 'quarry', 0xffffff, j * 8, -3.494, z, 8.001, 8.001, 1, -PI / 2)
    }
    box('plaster', 0x24262a, 0, -3.68, z, 29, .34, 8)
    box('plaster', 0x746b5d, 0, 12.29, z, 27, .44, 8)
    if (i % 3 === 0) {
      box('veneer', 0x866e58, 0, 11.88, z, 26, .67, .51)
      for (const s of sides) {
        const x = s * 5.38
        box('iron', 0x161d21, x, 11.29, z, .74, .32, 5.68)
        box('glow', 0xffead0, x, 11.08, z, .58, .15, 5.43)
      }
    }
    for (const s of sides) {
      const x = s * (s < 0 ? 12.63 : 13.11)
      const yaw = -s * PI / 2
      box('plaster', 0x887e70, x + s * .26, 4.29, z, .46, 15.68, 8)
      put('plane', 'glaze', s === 1 ? 0xe6dcca : 0xadbbb7, x, -.15, z, 8.001, 8, 1, 0, yaw)
      box('metalSheet', 0x8a8581, x - .078 * s, 3.89, z, .154, .138, 8)
      if (s === 1 && ![4, 7, 11].includes(i)) {
        put('plane', 'frosted', 0xffffff, x - .19, 6.53, z, 7.81, 9.24, 1, 0, yaw)
        for (const j of [-4, -1.33, 1.33]) {
          box('iron', 0x3a3830, x - .32, 6.53, z + j, .31, 9.51, j === -4 ? .37 : .113)
        }
        for (const h of [1.91, 5.62, 8.67, 11.16]) box('iron', 0x4a4235, x - .33, h, z, .31, .118, 8)
        box('veneer', 0xac8c64, x - .31, 1.79, z, .72, .193, 8)
      } else {
        box('plaster', 0xa79b83, x - .08 * s, 7.92, z, .162, 7.96, 8)
        tube('metalSheet', 0xc7b4a1, x - .52 * s, 9.37, z, .117, 8, PI / 2)
        box('iron', 0x3a3730, x - .33 * s, 9.37, z - 3.75, .65, .321, .141)
      }
      put('plane', 'contact', 0x141615, s * 7.41, -3.485, z, 3.6, 8.002, 1, -PI / 2, s > 0 ? 0 : PI)
    }
    if ([1, 5, 9, 12].includes(i)) {
      const x = i % 2 ? -5.63 : 5.61
      box('metalSheet', 0x8d8d89, x, -3.477, z + .56, .76, .034, 5.76)
      for (let j = 0; j < 34; j++) {
        box('iron', 0x161e20, x, -3.448, z + 3.21 - j * .161, .591, .032, .079)
      }
    }
  }
  box('plaster', 0x817867, 0, 4.25, end, 27, 15.51, .39)
  for (let i = -1; i <= 1; i++) put('plane', 'glaze', 0xd3c8ae, i * 8, -.29, end + .22, 8, 8, 1)
  box('iron', 0x282b2b, 0, .85, end + .29, 9.1, 8.82, .69)
  for (const s of sides) {
    const x = s * 2.13
    box('paint', 0x365958, x, .68, end + .63, 4.19, 8.41, .35)
    box('metalSheet', 0xc7c0b2, x, -2.69, end + .84, 4.12, 1.42, .09)
    box('metalSheet', 0xc7c0b2, x, .34, end + .84, 4.12, .71, .09)
    box('iron', 0x1c2624, x, 2.41, end + .84, 1.91, 2.42, .17)
    put('plane', 'frosted', 0xffe8c3, x, 2.41, end + .94, 1.61, 2.09, 1)
    line('iron', 0x9c8568, [s * 5.28, -3.49, end + .64], [s * 5.28, 11.43, end + .64], .094)
  }
  box('iron', 0x182321, 0, 6.1, end + .52, 3.87, 1.19, .43)
  put('plane', 'exit', 0xffffff, 0, 6.1, end + .76, 3.65, 1.02, 1)
}

function restaurant(stage) {
  const { length, put, box, shadow, line, rng } = stage
  const place = installKitchen(stage)
  kitchenGraphics(stage)
  const count = Math.ceil((length + 20) / 8)
  restaurantShell(stage, count)
  const steamOrigins = []
  const rows = [
    ['rack', 'butcher', 'range', 'prep', 'range', 'sink', 'fridge', 'rack', 'butcher', 'prep', 'range', 'fridge', 'sink', 'prep', 'butcher', 'rack', 'fridge'],
    ['fridge', 'prep', 'sink', 'butcher', 'rack', 'prep', 'sink', 'fridge', 'prep', 'butcher', 'sink', 'rack', 'butcher', 'range', 'prep', 'fridge', 'rack'],
  ]
  const floor = -3.49
  for (const s of sides) {
    const row = rows[s === 1 ? 1 : 0]
    const x = s < 0 ? -10.42 : 10.93
    for (let i = 0; i <= count; i++) {
      const z = 8 - i * 8
      const yaw = -s * PI / 2
      const kind = row[i % row.length]
      const j = i + (s === 1 ? 2 : 0)
      const shelf = (name, y, offset, inward = 0, spin = 0, size = 1, color) =>
        place(name, x - s * inward, y, z + offset, yaw + spin, size, color)
      shelf(kind, floor, 0)
      if (kind === 'fridge') continue
      if (kind === 'rack') {
        for (let h = 0; h < 5; h++) {
          const y = floor + .903 + h * 1.592
          if ((h + j) % 3 === 1) shelf('pantry', y, .79, .24, 0, .9)
          else {
            shelf('trays', y, -1.73, .19, .026)
            shelf((h + j) % 3 ? 'plates' : 'bowls', y, 1.81, .1, 0, .93)
          }
        }
        continue
      }
      if (kind === 'range') {
        shelf('hood', 3.84, 0, .12)
        shelf('stockpot', .558, 1.84 * s, -.041, .18, 1.17)
        shelf('wok', .588, -1.56 * s, .57, .38)
        steamOrigins.push([x, 2.71, z + 1.84 * s])
        if (i === 2 || i === 10) shelf('stockpot', .57, -.21, -.69, 1.48, .76)
      } else if (kind === 'sink') {
        shelf('trays', -2.683, -1.35, .31, 0, .93)
        shelf('bowls', -2.68, 2.11, .014, 0, .98)
        if (s < 0) shelf('cabinet', 3.96, 0)
      } else {
        const onTop = (name, offset, depth, size = 1, rot = .18) => {
          shelf(name, .487, offset, depth, rot, size)
          shadow(x - depth * s, .491, z + offset, 2.27 * size, 2.76 * size)
        }
        if (s < 0 && (kind === 'butcher' || j % 2)) {
          shelf('shelf', 3.52, 0)
          shelf('pantry', 3.61, -1.32, -.79, 0, .92)
          shelf('plates', 3.61, 2.12, -.89, 0, .96)
          shelf('cruet', 5.56, 1.08, -.79, .28, .86)
          shelf('bowls', 5.56, -2.09, -.93, .12, .89)
          shelf('knives', 2.19, .19, -2.02)
        } else if (s < 0 || [4, 7, 11].includes(i)) shelf('cabinet', 3.27, 0)
        if (kind === 'butcher') {
          shelf('bowls', -2.43, 1.72, .27, 0, 1.12)
          shelf('trays', -2.43, -1.48, .18, .036)
          onTop('utensils', -2.43, -.95)
          onTop('cruet', .31, -.86, .96, -.2)
          onTop('plates', 2.32, .43, .89)
          if (s < 0) {
            box('veneer', 0x603e26, x + 1.26, 7.25, z, .63, .49, 8.04)
            for (const b of sides) {
              shelf('lamp', 2.95, 1.92 * b, 1.26)
              put('plane', 'lampPool', 0xffc677, x + .31, .516, z + b * 1.92, 3.22, 3.97, 1, -PI / 2)
            }
          }
        } else {
          onTop('bowls', j % 2 ? 1.48 : -1.48, .24, .93)
          onTop('utensils', j % 2 ? -2.71 : 2.71, -.89, .86)
          onTop('cruet', j % 2 ? -1.32 : 1.21, .12, .93, -.31)
        }
      }
      if (i === 1 && s < 0 || i === 9 && s < 0 || i === 12 && s === 1) {
        const post = x - s * 1.71
        for (const b of sides) line('chrome', 0xcfc5b7, [post, 2.67, z + b * 3.13], [post, 7.23, z + b * 3.13], .044)
        box('metalSheet', 0x89847b, post, 2.73, z, .105, .201, 6.64)
        for (let k = 0; k < 6; k++) {
          const h = .83 + .56 * rng()
          const p = z - 2.71 + k * .832
          put('plane', 'ticket', 0xffffff, post - s * .09, 2.68 - .5 * h, p, .728, h, 1, -.083, yaw, (rng() - .5) * .16)
          box('iron', 0x282520, post - s * .12, 2.692, p, .078, .21, .228)
        }
      }
    }
  }
  // Service trolleys intrude slightly into unused areas of the side aisles.
  for (const [s, distance, angle] of [[1, 10, -.08], [-1, 35, .11], [1, 54, .04], [-1, 71, .04], [1, 84, -.07]]) {
    const x = 7.06 * s, z = -distance, yaw = -s * PI / 2 + angle
    place('cart', x, floor, z, yaw, .92)
    shadow(x, -3.479, z, 3.38, 5.32)
    place('trays', x, -2.703, z, yaw, .91)
    place('bowls', x, -1.54, z + .83, yaw, .79)
    for (let j = -1; j <= 1; j++) {
      place('plates', x, -.397, z + j * 1.27, yaw, .59)
      if (j === 0) place('plates', x, .132, z, yaw, .59)
    }
  }
  steam(stage, steamOrigins)
}

function gulls({ group, length, animate, clock, rng }, count) {
  // Each pair of wings bends at the shoulder in the vertex shader.
  const wing = new T.BufferGeometry()
  const vertices = [], vertexColors = []
  for (const s of sides) {
    for (const [x, y, z] of [
      [0, 0, -.19], [.49, .19, -.16], [0, 0, .22],
      [0, 0, .22], [.49, .19, -.16], [.49, .17, .14],
      [.49, .17, .14], [.49, .19, -.16], [1.08, .1, .2],
      [0, .08, -.36], [.12, 0, -.03], [0, -.13, .02],
      [0, .08, -.36], [0, .05, .39], [.12, 0, -.03],
      [0, .05, .39], [.12, 0, -.03], [0, -.13, .02],
    ]) {
      vertices.push(x * s, y, z)
      const c = x > .94 ? .14 : .94
      vertexColors.push(c, c, c)
    }
  }
  wing.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  wing.setAttribute('color', new T.Float32BufferAttribute(vertexColors, 3))
  wing.computeVertexNormals()
  const feathers = new T.MeshStandardMaterial({ color: 0xfff6df, vertexColors: true, side: T.DoubleSide })
  feathers.onBeforeCompile = shader => {
    shader.uniforms.uClock = clock
    shader.vertexShader = 'uniform float uClock;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float span = abs(position.x);
       float phase = (uClock * 4.9) + instanceMatrix[3].z * .65;
       transformed.y += sin(phase - span) * .4 * span;`,
    )
  }
  const flock = new T.InstancedMesh(wing, feathers, count)
  flock.name = 'Harbor gulls'
  flock.frustumCulled = false
  group.add(flock)
  const centers = Array.from({ length: count }, (_, i) => [rng() * 6, 10.92 + rng() * 2.8, -length * i / count - 13])
  const bird = new T.Object3D()
  animate.push(t => {
    centers.forEach(([offset, y, z], i) => {
      const a = offset + t * (.18 + .05 * Math.sin(i))
      bird.position.set(10 * Math.sin(a), y + 1.1 * Math.sin(t + offset), z + 7 * Math.cos(a))
      bird.rotation.set(.08 * Math.cos(t + i), a - PI / 2, -.23)
      bird.scale.setScalar(.68 + .17 * Math.sin(i))
      bird.updateMatrix()
      flock.setMatrixAt(i, bird.matrix)
    })
    flock.instanceMatrix.needsUpdate = true
  })
}

function stonePines({ rng, put, tube }, x, y, z, count) {
  for (let i = 0; i < count; i++) {
    const h = 4 + 5 * rng()
    const a = x + 3.2 * (rng() - .5), b = z + 3.4 * (rng() - .5)
    tube('wood', 0x694031, a, y + h * .27, b, .16, h * .54)
    put('stone', 'leaf', i % 2 ? 0x347656 : 0x225e4b, a, y + h * .58, b, .86, h * .54, .9, .05, i * .3, -.05)
    put('berry', 'leaf', 0x609055, a, y + h * .87, b, .7, h * .32, .74, .08, i * .4)
  }
}

function blossoms({ put, rng }, x, y, z, length, color) {
  for (let i = 0; i < length * 2.3; i++) {
    const p = z - length * .5 + rng() * length
    const h = y + .25 * rng()
    const radius = .25 + .25 * rng()
    put('berry', 'leaf', i % 3 ? 0x479345 : 0x156944, x, h, p, .43, radius, radius * 1.3, .14, p * .17)
    put('berry', 'leaf', color, x - Math.sign(x) * .29, h + .12, p, .29, .7 * radius, radius * .87, p, .45)
    if (!(i % 3)) put('berry', 'leaf', 0x76a74b, x - Math.sign(x) * .33, h - .34, p + .04, .16, .43, .23, p * .04, .15)
  }
}

function shutters(stage, s, x, y, z, paint, balcony) {
  const { box } = stage
  box('paint', 0xffe2af, x - s * .08, y + 1.14, z, .21, 2.56, 1.99)
  box('glass', 0x254253, x - s * .22, y + 1.16, z, .13, 2.28, 1.68)
  box('wood', 0xffd899, x - s * .32, y + 1.16, z, .09, 2.32, .084)
  box('wood', 0xffdfae, x - s * .32, y + 1.41, z, .09, .12, 1.75)
  for (const a of sides) {
    const p = z + a * 1.36
    box('wood', paint, x - s * .28, y + 1.16, p, .16, 2.44, .72)
    for (const h of [.23, 1.23, 2.12]) box('wood', 0x1f4c4b, x - s * .39, y + h, p, .06, .085, .66)
  }
  box('plaster', ivory, x - s * .32, y - .1, z, .8, .18, 2.35)
  if (!balcony) return
  box('plaster', ivory, x - s * .92, y - .22, z, 1.98, .29, 3.79)
  for (const sign of sides) {
    box('iron', ink, x - s * .96, y + .84, z + sign * 1.83, 1.85, .092, .12)
    box('iron', ink, x - s * 1.84, y + .42, z + sign * 1.83, .12, 1.02, .12)
  }
  for (let j = -3; j < 4; j++) box('iron', ink, x - s * 1.84, y + .38, z + j * .46, .054, 1, .054)
  box('iron', ink, x - s * 1.84, y + .84, z, .13, .1, 3.8)
  box('wood', 0xc55835, x - s * 2, y + .39, z, .51, .43, 2.99)
  blossoms(stage, x - s * 2.12, y + .63, z, 2.91, stage.rng() < .5 ? 0xff4368 : 0xce1e57)
}


function quay({ shapes, materials }) {
  const stones = canvas(768, 192, (ctx, w, h) => {
    const rng = randomSequence(64)
    ctx.fillStyle = '#ac7855'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < 5; y++) for (let x = -1; x < 8; x++) {
      const px = x * 96 + (y % 2) * 48, py = y * 39
      ctx.fillStyle = '#ebc597'
      ctx.fillRect(px + 1, py + 1, 93, 36)
      ctx.fillStyle = ['#da9b6a', '#dfa978', '#d18b62', '#c78f62', '#e4ac7d'][Math.floor(5 * rng())]
      ctx.fillRect(px + 1, py + 4, 93, 33)
      for (let i = 0; i < 18; i++) {
        ctx.fillStyle = '#83501c34'
        ctx.fillRect(px + rng() * 89, py + 6 + rng() * 28, 1 + rng() * 6, 1.6)
      }
    }
    const shadow = ctx.createLinearGradient(0, 0, 0, h)
    shadow.addColorStop(0, '#572210b5')
    shadow.addColorStop(.43, '#5f482808')
    shadow.addColorStop(.74, '#1558558a')
    shadow.addColorStop(.87, '#164443ed')
    ctx.fillStyle = shadow
    ctx.fillRect(0, 0, w, h)
  })
  materials.seawall = new T.MeshStandardMaterial({ map: stones, bumpMap: stones, bumpScale: .059, roughness: .84 })
  const medallion = canvas(384, 384, (ctx, w, h) => {
    ctx.fillStyle = '#034766'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#ffdd99'
    ctx.lineWidth = 11
    ctx.beginPath()
    ctx.arc(192, 192, 175, 0, TAU)
    ctx.stroke()
    ctx.fillStyle = '#ffb317'
    ctx.beginPath()
    ctx.ellipse(191, 161, 83, 57, -.53, 0, TAU)
    ctx.fill()
    ctx.fillStyle = '#ffdd59'
    ctx.beginPath()
    ctx.ellipse(156, 156, 28, 9, -.73, 0, TAU)
    ctx.fill()
    ctx.fillStyle = '#50c856'
    ctx.beginPath()
    ctx.ellipse(186, 78, 51, 17, .19, 0, TAU)
    ctx.fill()
    ctx.fillStyle = '#fff5d5'
    ctx.font = 'bold 56px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.fillText('LIMONE', 192, 289)
  })
  shapes.disk = new T.CircleGeometry(1, 32)
  materials.citrus = new T.MeshStandardMaterial({ map: medallion, roughness: .52, emissiveMap: medallion, emissive: 0xffd58a, emissiveIntensity: .31 })
}

function cafe(stage, s, z, id) {
  const { box, orb, put, tube, line, shadow } = stage
  const x = s * 10.99, p = z - 4.66
  const tint = id % 2 ? 0xe84336 : 0x12868e
  parasol(stage, x, -.42, z, tint)
  tube('wood', 0x834e32, x, .26, z, .16, 1.35)
  tube('wood', 0xe9a451, x, .89, z, 1.47, .19)
  for (const b of sides) {
    const chair = z + 2.16 * b
    shadow(x, -.42, chair, 2.2, 2.48)
    for (const sign of sides) {
      box('wood', 0x7a4332, x + sign * .57, -.021, chair - .49 * b, .12, .97, .12)
      box('wood', 0x7a4332, x + sign * .57, .45, chair + .53 * b, .12, 1.81, .12)
    }
    box('wood', tint, x, .34, chair, 1.31, .17, 1.22)
    box('wood', tint, x, 1.21, chair + .53 * b, 1.34, .47, .15)
    tube('wax', ivory, x, 1.01, z + .86 * b, .41, .06)
    tube('wax', tint, x, 1.23, z + .86 * b, .26, .39)
    tube('wax', 0x663622, x, 1.44, z + .86 * b, .21, .02)
  }
  const sx = s * 10.54
  line('iron', ink, [sx, -.42, p], [sx, 4.61, p], .081)
  line('iron', ink, [sx, 4.61, p], [s * 13.47, 4.61, p], .073)
  tube('gold', gold, sx, 3.26, p, 1.19, .21, PI / 2, -s * .57)
  put('disk', 'citrus', 0xffffff, sx - s * .071, 3.26, p + .1, 1.14, 1.14, 1, 0, -s * .57)
  orb('gold', gold, sx, 4.66, p, .15, .15, .15)
}

function marketHouse(stage, s, z, id) {
  const { put, box, rng, line } = stage
  const colors = [0xffbb64, 0xff8163, 0x85d4ca, 0xebad89, 0xffe2a1, 0xf19355, 0xe79980, 0xffcb6e]
  const trims = [0x278975, 0x166070, 0x376990, 0x28795e]
  const front = 13.25 + rng() * 1.5, x = s * front
  const floors = 1 + Math.floor(3.2 * rng())
  const h = 4.76 + floors * 3.85
  const color = colors[id % colors.length], trim = trims[id % trims.length]
  box('plaster', color, s * (front + 4.04), h / 2 - .23, z, 8.09, h + .46, 11.91)
  box('plaster', 0xffddaa, x - .17 * s, 4.22, z, .36, .29, 11.94)
  box('plaster', 0xffe3b6, x - .21 * s, h - .2, z, .57, .39, 11.97)
  for (const b of sides) {
    box('plaster', 0xd69d77, x - s * .09, 1.92, z + b * 5.72, .29, 4.5, .51)
    const roofX = s * (front + 4.04 + b * 2.31)
    box('wood', 0xc04f31, roofX, h + .72, z, 4.99, .31, 12.03, 0, 0, -s * b * .35)
    for (let j = -5; j <= 5; j++) {
      box('wood', 0xe27542, roofX, h + .89, z + j * 1.04, 5, .16, .114, 0, 0, -s * b * .35)
    }
  }
  box('plaster', color, x + s * 5.77, h + 1.7, z - 2.74, 1.02, 2.95, 1.04)
  box('wood', 0xa64c32, x + s * 5.77, h + 3.23, z - 2.74, 1.32, .31, 1.37)
  for (let i = -1; i <= 1; i++) {
    const p = z + i * 3.8
    put('arch', 'paint', ivory, x - .22 * s, -.41, p, 3.35, 4.26, 1, 0, -s * PI / 2)
    put('arch', 'glass', 0x224054, x - .26 * s, -.41, p, 2.87, 3.99, 1, 0, -s * PI / 2)
    box('wood', trim, x - .3 * s, 1.58, p, .14, 4, .14)
    box('wood', trim, x - .3 * s, 2.46, p, .14, .15, 2.8)
    for (let j = 0; j < floors; j++) shutters(stage, s, x, 4.95 + j * 3.85, p, trim, (i + j + id) % 3 === 0)
  }
  if (id % 6 === 1 || id % 6 === 4) return
  const edge = s * 8.73
  const fabric = [0xe13b38, 0x27899c, 0xfc9b23, 0x21835d][id % 4]
  const canopyCenter = (x + edge) / 2
  const awningLength = front - Math.abs(edge)
  const slope = s * Math.atan2(1.18, awningLength)
  for (let i = 0; i < 9; i++) {
    const tint = i % 2 ? 0xffefc6 : fabric, p = z - 3.84 + .96 * i
    box('paint', tint, canopyCenter, 3.88, p, Math.hypot(awningLength, 1.18) + .06, .112, .968, 0, 0, slope)
    box('paint', tint, edge, 3.09, p, .108, .47, .966)
    put('scallop', 'paint', tint, edge, 2.88, p, .48, .256, 1, 0, -s * PI / 2)
  }
  for (const end of sides) {
    const p = z + end * 4.26
    line('wood', 0x96431e, [edge, -.47, p], [edge, 3.28, p], .071)
    line('wood', 0x874623, [edge, 2.16, p], [edge + s * 1.59, 3.59, p], .078)
  }
  box('wood', 0x855036, edge, 2.99, z, .11, .095, 8.78)
}

function fruitStall(stage, s, z, id) {
  const { box, put, rng, shadow } = stage
  const x = s * 10.39
  const fruit = [0xff9c1f, 0xe84823, 0x7dbd49, 0xffd245, 0x964797]
  shadow(x, -.42, z, 4.4, 9.92)
  box('wood', 0x713e26, x, .04, z, 2.26, .88, 7.85)
  box('wood', 0xd18242, x, .54, z, 2.55, .14, 8.15)
  for (let j = -1; j <= 1; j++) {
    const p = z + j * 2.63
    const color = fruit[(id + j + 1) % 5]
    for (const b of sides) {
      box('wood', 0xd8944d, x + b * 1.08, .8, p, .11, .48, 2.49)
      box('wood', 0xba7137, x, .8, p + b * 1.18, 2.23, .48, .11)
      box('wood', 0xe3ad68, x - s * 1.08, .18, p + b * 1.14, .15, 1.76, .16)
    }
    for (let k = 0; k < 13; k++) {
      const size = .24 + rng() * .104
      const a = x + (k % 3 - 1) * .62, q = p - .81 + Math.floor(k / 3) * .55
      const top = k === 12
      put('berry', 'wax', color, top ? x : a, .93 + rng() * .13 + (top ? .4 : 0), top ? p : q, size, size, size, q, z)
    }
    box('paint', ivory, x - s * 1.21, .8, p, .04, .39, .76)
    box('paint', ink, x - s * 1.24, .82, p, .02, .08, .39)
  }
}

function marketBridge(stage, z) {
  const { put, box, tube, shapes, line } = stage
  const arch = new T.Shape()
  arch.moveTo(-16, -4)
  arch.lineTo(-8.1, -4)
  arch.lineTo(-8.1, -1)
  arch.bezierCurveTo(-8, 6.71, 8, 6.71, 8.1, -1)
  arch.lineTo(8.1, -4)
  arch.lineTo(16, -4)
  arch.lineTo(16, 6.05)
  arch.lineTo(-16, 6.05)
  arch.closePath()
  shapes.bridge = new T.ExtrudeGeometry(arch, { depth: 3.4, bevelEnabled: false, curveSegments: 28 })
  put('bridge', 'plaster', 0xe7ad76, 0, 0, z - 3.4, 1, 1, 1)
  box('plaster', ivory, 0, 6.17, z - 1.62, 32, .49, 4.07)
  box('plaster', ivory, 0, 7.58, z, 32, .22, .5)
  for (let i = -15; i <= 15; i++) box('plaster', 0xffdda2, i, 6.95, z, .36, 1.4, .39)
  for (let i = 0; i < 25; i++) {
    const a = PI * i / 24
    box('plaster', i % 2 ? ivory : 0xeccca0, Math.cos(a) * 8.52, -1.08 + Math.sin(a) * 6.21, z + .22, .97, .78, .51, 0, 0, a)
  }
  bunting(stage, [-11, 6.17, z + .81], [11, 6.17, z + .81], 1.62, 18)
  // Clock tower rises behind the arcade and reads above the rooftops.
  const x = 8.72, p = z - 7.12
  box('plaster', 0xfaab58, x, 6.81, p, 5.5, 20.61, 5.49)
  for (const h of [9.08, 16.16, 21.83]) box('plaster', ivory, x, h, p, 6.24, .55, 6.27)
  for (const a of sides) for (const b of sides) box('plaster', 0xffdec0, x + a * 2.19, 19, p + b * 2.19, .89, 5.63, .89)
  put('cone', 'iron', 0x438680, x, 24.18, p, 4.02, 5.14, 4.02)
  tube('gold', gold, x, 27.16, p, .093, 1.81)
  put('ball', 'gold', gold, x, 27.97, p, .27, .27, .27)
  tube('iron', 0x805339, x, 19.16, p, 1.15, 1.59)
  tube('gold', gold, x, 18.44, p, 1.44, .29)
  tube('iron', ink, x, 12.69, p + 2.91, 2.04, .26, PI / 2)
  tube('paint', ivory, x, 12.69, p + 3.09, 1.8, .15, PI / 2)
  line('iron', ink, [x, 12.7, p + 3.25], [x - .91, 13.38, p + 3.25], .078)
  line('iron', ink, [x, 12.7, p + 3.25], [x + .51, 14, p + 3.25], .079)
  for (let i = 0; i < 12; i++) {
    const theta = i * TAU / 12
    box('iron', ink, x + 1.54 * Math.cos(theta), 12.69 + 1.54 * Math.sin(theta), p + 3.2, .26, .11, .053, 0, 0, theta)
  }
  stonePines(stage, -10.9, 5.7, z - 2, 5)
}

function market(stage) {
  const { length, box, put, tube, shapes } = stage
  quay(stage)
  const arch = new T.Shape()
  arch.moveTo(-.5, 0)
  arch.lineTo(-.5, .66)
  arch.bezierCurveTo(-.5, 1.12, .5, 1.12, .5, .66)
  arch.lineTo(.5, 0)
  arch.closePath()
  shapes.arch = new T.ShapeGeometry(arch, 12)
  const scallop = new T.Shape()
  scallop.absarc(0, 0, 1, PI, TAU, false)
  shapes.scallop = new T.ShapeGeometry(scallop, 5)
  const bays = Math.ceil((length + 28) / 12)
  for (let i = 0; i < bays; i++) {
    const z = 8 - i * 12
    for (const s of sides) {
      const id = i + (s === 1 ? 2 : 0)
      box('seawall', 0xffffff, s * 14.14, -2.32, z, 11.5, 3.31, 12)
      box('plaster', 0xf3c48d, s * 14.14, -.55, z, 11.89, .26, 12)
      for (let j = -2; j <= 2; j++) {
        box('plaster', j % 2 ? 0xdfae79 : 0xd7a478, s * 8.43, -1.04, z + j * 2.4, .42, .69, 2.34)
      }
      const post = 8.46 * s
      tube('wood', 0x815337, post, -1.61, z - 5.41, .29, 5.16)
      tube('iron', 0x444046, post, .88, z - 5.41, .32, .24)
      tube('wood', ivory, post, .36, z - 5.41, .308, .28)
      marketHouse(stage, s, z, id)
      if (id % 6 === 1) cafe(stage, s, z, id)
      else if (id % 6 !== 4) fruitStall(stage, s, z, id)
      else {
        for (const end of sides) {
          const x = s * 10.33, p = z + end * 2.18
          stage.shadow(x, -.42, p, 3.32, 3.59)
          put('taper', 'plaster', 0xd77443, x, .29, p, .97, 1.42, .97, PI)
          tube('plaster', 0xee9454, x, 1.02, p, 1.02, .24)
          blossoms(stage, x, 1.38, p, 1.44, id % 2 ? 0xffc841 : 0xf74770)
          if (end < 0) stonePines(stage, s * 11.95, -.42, p - 1.79, 2)
        }
      }
    }
    if (!(i % 2)) bunting(stage, [-12.22, 12.11, z - 4.31], [12.22, 13.09, z - 8.95], 1.73, 17)
  }
  marketBridge(stage, -length - 18)
  horizon(stage)
  gulls(stage, 14)
}

function horizon({ length, rng, put }) {
  for (let i = -7; i <= 7; i++) {
    const h = 3.8 + 4.8 * rng()
    put('stone', 'plaster', i % 2 ? 0x70a18c : 0x529883, i * 13, -4.71, -length - 58 - 19 * rng(), 18, h, 21, 0, i, .25)
  }
}


// Bilinear parameter grids for curved hulls, billowing sailcloth, sand and leaves.
function patch(columns, rows, at) {
  const positions = [], index = [], uv = [], colors = []
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const u = i / columns, v = j / rows
    const [x, y, z, r = 1, g = r, b = r] = at(u, v, i, j)
    positions.push(x, y, z)
    colors.push(r, g, b)
    uv.push(u, v)
    if (!i || !j) continue
    const d = j * (columns + 1) + i, a = d - columns - 2
    index.push(a, a + 1, d, a, d, d - 1)
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(index)
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.computeVertexNormals()
  return geo
}

function seaShapes({ shapes, materials, clock }) {
  const finish = roughness => new T.MeshStandardMaterial({ side: T.DoubleSide, roughness, vertexColors: true })
  materials.foliage = finish(.74)
  materials.sand = finish(.98)
  const grain = materials.plaster.map
  materials.sand.map = materials.sand.bumpMap = grain
  materials.sand.bumpScale = .08
  shapes.hull = patch(26, 4, (u, v) => {
    const a = u * TAU, c = Math.cos(a), radius = .25 + .75 * Math.pow(v, .39)
    return [Math.sin(a) * radius * (1 - .43 * c), v * (1 + .12 * c * c), c * radius, .6 + v * .4]
  })
  shapes.sail = patch(8, 15, (u, v, i, j) => {
    const c = j >= 10 && j < 13 ? 1 : .88
    return [.21 * Math.sin(PI * u) * (1 - v) + .11 * Math.sin(PI * v), v + .06 * u * (1 - v), (1 - v * .983) * u, c]
  })
  shapes.sandbar = patch(36, 11, (u, v) => {
    const t = u * TAU, r = v * (1 + .036 * Math.sin(3 * t) + .024 * Math.cos(5 * t))
    const dry = v > .84 ? .64 : 1
    return [r * Math.cos(t), 1 - Math.pow(v, 4), r * Math.sin(t), dry, dry * .92, dry * .81]
  })
  shapes.frond = patch(2, 16, (u, v, i, j) => {
    const cut = j % 4 === 0 ? .29 : 1
    const width = Math.pow(Math.sin(v * PI), .64) * .154
    const shade = .53 + .41 * v + (.05 * (j % 2))
    return [v + Math.abs(u - .5) * width, .36 * Math.sin(v * PI) - .26 * v - Math.abs(u - .5) * width * 1.1,
      (u * 2 - 1) * width * (i === 0 || i === 2 ? cut : 1), shade, shade, shade * .75]
  })
  materials.foliage.onBeforeCompile = shader => {
    shader.uniforms.uClock = clock
    shader.vertexShader = 'uniform float uClock;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       transformed.y += position.x * position.x * .047 * sin(2.3 * uClock + instanceMatrix[0].x + instanceMatrix[3].z * .3);`,
    )
  }
}

function yacht({ put, line }, x, z, yaw, scale, tint) {
  const pos = (u, h, v) => [
    x + (u * Math.cos(yaw) + v * Math.sin(yaw)) * scale,
    -3.48 + h * scale,
    z + (v * Math.cos(yaw) - u * Math.sin(yaw)) * scale,
  ]
  const part = (shape, finish, color, u, h, v, w, height, depth, flip = 0) =>
    put(shape, finish, color, ...pos(u, h, v), scale * w, scale * height, scale * depth, 0, yaw + flip)
  part('hull', 'deck', tint, 0, -.72, 0, 1.44, 1.62, 4.1)
  part('hull', 'deck', ivory, 0, -.31, 0, 1.48, 1.64, 4.18)
  part('hull', 'deck', 0xbd6636, 0, 1.1, 0, 1.49, .29, 4.2)
  part('ball', 'wood', 0xcd8553, 0, 1.32, -.42, 1.49, .23, 3.59)
  part('cube', 'paint', ivory, 0, 1.73, -.95, 2.01, .86, 2.52)
  part('cube', 'glass', ink, 0, 1.95, -.95, 2.07, .37, 2.56)
  part('cube', 'paint', ivory, 0, 2.19, -.95, 2.19, .17, 2.81)
  part('column', 'iron', 0x40404a, 0, 5.63, .61, .079, 8.63, .079)
  part('column', 'gold', gold, 0, 9.93, .61, .125, .27, .125)
  part('pennant', 'textile', tint, 0, 9.78, -.1, 1.35, .71, 1, PI / 2)
  part('sail', 'deck', tint, 0, 2.84, .58, 2.96, 6.29, 3.86, PI)
  part('sail', 'deck', ivory, 0, 2.09, .78, 2.53, 6.63, 3.11)
  for (const sign of sides) {
    line('iron', ink, pos(0, 9.53, .61), pos(0, 1.45, sign * 3.99), .022 * scale)
    line('iron', ink, pos(0, 8.77, .61), pos(sign * 1.44, 1.43, -.58), .021 * scale)
    for (let j = 0; j < 3; j++) {
      const p = -2 + 1.02 * j
      const bx = sign * (1.44 + (j === 1 ? .17 : 0))
      part('ball', 'paint', j === 1 ? tint : ivory, bx, .87, p, .193, .52, .193)
      line('iron', ink, pos(bx, 1.28, p), pos(bx * .7, 1.54, p), .018 * scale)
    }
  }
  line('iron', ink, pos(0, 2.84, .6), pos(0, 3.08, -3.36), .051 * scale)
}

function palm({ line, put, rng }, x, y, z, h, drift) {
  const cap = x + drift
  for (let j = 0; j < 8; j++) {
    const point = u => [x + drift * (1 - Math.cos(u * PI * .5)), y + h * u, z + Math.sin(u * PI) * .51]
    const a = point(j / 8), b = point((j + 1) / 8)
    const w = .39 - .021 * j
    line('wood', j % 2 ? 0x99532f : 0x87472e, a, b, w, 'taper')
    line('wood', 0xb67a4a, a, point(j / 8 + .014), w * 1.04)
  }
  for (let j = 0; j < 11; j++) {
    const length = 3.1 + 1.31 * rng()
    const color = [0x48a35f, 0x177560, 0x65af52, 0x3e9759][j % 4]
    put('frond', 'foliage', color, cap, y + h, z, length, length, length, 0, j * TAU / 11, (j % 3 - .91) * .35)
  }
  for (let j = 0; j < 3; j++) put('stone', 'wood', 0x78462c, cap + Math.cos(j * 2.09) * .41, y + h - .44, z + Math.sin(j * 2.09) * .41, .32, .41, .32)
}

function parasol({ put, tube, shadow }, x, y, z, tint) {
  shadow(x, y, z, 4.54, 4.32)
  tube('wood', 0x8c4625, x, y + 1.86, z, .076, 3.82)
  tube('gold', gold, x, y + 3.84, z, .14, .21)
  for (let j = 0; j < 8; j++) put('umbrella', 'deck', j % 2 ? ivory : tint, x, y + 2.78, z, 2.47, 1.04, 2.47, 0, j * PI / 4)
}

function lounger({ box, line }, x, y, z, color) {
  for (const s of sides) {
    const p = z + .66 * s
    line('wood', 0xab653d, [x - 1.31, y, p], [x + .82, y + .86, p], .071)
    line('wood', 0xab653d, [x - .78, y + .96, p], [x + 1.32, y, p], .071)
    line('wood', ivory, [x - 1.86, y + 1.73, p], [x - .39, y + .58, p], .071)
  }
  for (let i = -2; i <= 2; i++) {
    box('paint', i % 2 ? ivory : color, x + .33, y + .65, z + .26 * i, 1.84, .09, .26)
    box('paint', i % 2 ? ivory : color, x - 1.17, y + 1.16, z + .26 * i, 1.75, .09, .26, 0, 0, -.68)
  }
}

function lifeguardHut({ line, box, put }, x, y, z) {
  for (const a of sides) for (const b of sides) {
    const u = x + a * 2.35, p = z + b * 2.35
    line('wood', 0x80462d, [u, y - .51, p], [u, y + 3.31, p], .22)
    line('wood', 0x98562f, [u, y, p], [u, y + 2.57, z - b * 2.35], .096)
  }
  const h = y + 3.07
  box('wood', ivory, x, h, z, 6.52, .33, 6.78)
  box('wood', 0xe1442f, x - .48, h + 1.12, z, 4.72, 2.06, 4.58)
  box('glass', 0x274a61, x - .48, h + 2.56, z, 4.43, 1.58, 4.26)
  for (const sign of sides) {
    box('wood', ivory, x + 1.81, h + 2.56, z + sign * 2.12, .19, 1.71, .19)
    box('wood', 0xed4536, x - .48, h + 3.76, z + sign * 1.46, 5.59, .21, 3.19, .29 * sign)
    box('wood', ivory, x + 2.29, h + 3.73, z + sign * 1.46, .13, .31, 3.2, .29 * sign)
    const p = z + sign * .92
    line('wood', ivory, [x + 4.54, y - .25, p], [x + 2.9, h + .47, p], .088)
  }
  box('paint', ivory, x + 1.92, h + 1.08, z, .13, 1.18, .4)
  box('paint', ivory, x + 1.92, h + 1.08, z, .13, .4, 1.18)
  put('tube', 'wax', 0xf65229, x + 2.01, h + 1.12, z + 1.38, .53, .53, .53, 0, PI / 2)
  for (let j = 0; j < 7; j++) box('wood', 0xc27b4c, x + 4.23 - j * .18, y + .29 + j * .4, z, .44, .16, 1.98)
}

function lighthouse(stage, x, z) {
  const { box, tube, put, line, shapes, materials, rig, rng } = stage
  for (let j = 0; j < 24; j++) {
    const phi = j * TAU / 24
    const h = 1.6 + 2.1 * rng()
    put('stone', 'plaster', j % 2 ? 0x6d5261 : 0x634966, x + 5.86 * Math.cos(phi), -2.49, z + 5.81 * Math.sin(phi), 2.35, h, 2.77, phi, h, 0)
  }
  put('stone', 'plaster', 0x84635c, x, -2.76, z, 6.45, 4.17, 6.47)
  for (let j = 0; j < 5; j++) {
    const r = 2.77 - j * .21
    shapes['tower' + j] = new T.CylinderGeometry(r - .21, r, 2.38, 27)
    put('tower' + j, 'plaster', j % 2 ? 0xe43f29 : ivory, x, 2.12 + j * 2.36, z, 1, 1, 1)
    box('glass', ink, x, 2.26 + j * 2.36, z + r - .14, .46, 1.28, .26)
    box('glass', ink, x + r - .14, 2.26 + j * 2.36, z, .26, 1.28, .46)
  }
  tube('iron', ink, x, 12.94, z, 2.49, .56)
  tube('paint', vermilion, x, 13.57, z, 1.72, .81)
  tube('glow', 0xffec9d, x, 15.02, z, 1.5, 2.16)
  tube('iron', ink, x, 16.18, z, 1.94, .33)
  put('cone', 'wax', vermilion, x, 17.04, z, 2.15, 1.64, 2.15)
  tube('gold', gold, x, 18.19, z, .078, 1.11)
  for (let j = 0; j < 12; j++) {
    const a = j * TAU / 12
    const pt = (phi, y, r) => [x + r * Math.cos(phi), y, z + r * Math.sin(phi)]
    line('iron', ink, pt(a, 13.2, 2.31), pt(a, 14.42, 2.31), .046)
    line('iron', ink, pt(a, 14.42, 2.31), pt(a + TAU / 12, 14.42, 2.31), .054)
    line('iron', ink, pt(a, 13.9, 1.55), pt(a, 16.09, 1.55), .083)
  }
  shapes.beam = new T.CylinderGeometry(.77, 4.86, 43, 20, 1, true)
  const veil = canvas(32, 128, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, h)
    gradient.addColorStop(0, '#fff')
    gradient.addColorStop(.52, '#ffffff37')
    gradient.addColorStop(1, '#ffffff00')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)
  })
  materials.beacon = new T.MeshBasicMaterial({ map: veil, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: .19 })
  rig(x, 15.04, z, () => {
    put('beam', 'beacon', 0xffdb83, 0, -1.06, 21.48, 1, 1, 1, -PI / 2 + .05)
  }, (pivot, t) => {
    pivot.rotation.y = t * .62
  })
}

function marina(stage) {
  const { rng, put, box, tube, length, rig } = stage
  seaShapes(stage)
  for (let i = 0; i < 5; i++) {
    const z = 5 - i * 22.5, x = -18.7 + .48 * Math.sin(i)
    put('sandbar', 'sand', 0xffd797, x, -3.84, z, 9.24, 3.1, 15.72)
    for (const s of sides) {
      palm(stage, x + .69, -1, z + 7.68 * s, 6.23 + 3.32 * rng(), 1.88 + 1.97 * rng())
      palm(stage, x - 4.19, -1, z + 3.73 * s, 7.27 + 3.08 * rng(), -1.94)
      for (let j = 0; j < 5; j++) {
        put('stone', 'plaster', j % 2 ? 0x805f62 : 0x956e63, -11.63 + rng(), -3.21, z + (6.26 + 5.08 * rng()) * s, 1.52, 1.71 * rng(), 1.57, z, i, 0)
      }
    }
    if (i === 2) lifeguardHut(stage, x + 3.13, -.99, z)
    else {
      parasol(stage, x + 3.14, -.84, z + .43, colors[i % 4])
      for (const s of sides) lounger(stage, x + 4.27, -.96, z + s * 1.59, colors[i % 4])
    }
  }
  for (let i = 0; i < 8; i++) {
    const z = 5 - i * 12.3
    box('wood', 0x592e25, 17.24, -1.46, z, 4.02, .51, 12.3)
    for (let j = 0; j < 13; j++) box('wood', j % 2 ? 0xc37744 : 0xa84f2d, 17.24, -1.11, z + (j - 6) * .947, 4.43, .21, .924)
    for (const s of sides) {
      const u = 17.19 + s * 1.92
      tube('wood', 0x673d2d, u, -1.72, z, .32, 5.06)
      tube('paint', ivory, u, .74, z, .34, .27)
      wire(stage, [u, .38, z], [u, .38, z - 12.3], 1.06, 8, () => {})
    }
    if (!(i % 2)) put('tube', 'wax', vermilion, 14.72, -.41, z, .73, .73, .73, 0, PI / 2)
  }
  for (const side of sides) {
    for (let j = 0; j < 13; j++) {
      const h = 5.14 + 7.24 * rng()
      put('stone', 'plaster', j % 2 ? 0x86667b : 0x946b75, side * (45 + 13 * rng()), -4.1, 14 - j * 13.43, 14.9, h, 14.58, .24, j)
    }
  }
  for (let j = 0; j < 10; j++) {
    put('stone', 'plaster', j % 2 ? 0xa57479 : 0x875f7a, 21.43 + 2.69 * j, -3.89, -length + 11.18, 3.58, 2.14 + 1.91 * rng(), 4.98, j, .31)
  }
  lighthouse(stage, -16.6, -length - 17.21)
  rig(0, 0, 0, () => {
    for (let i = 0; i < 8; i++) yacht(stage, 11.69 + rng() * .44, .82 - i * 12.24, .37 * Math.sin(i * 3.46 + 1), .92 + .21 * rng(), colors[i % 4])
    yacht(stage, 20.14, -length - 15.78, 1.06, 1.59, 0xff7138)
    yacht(stage, -7.82, -length - 34.67, -1.45, .86, 0xe8c360)
    for (let i = 0; i < 5; i++) yacht(stage, 26.18 + rng() * 6.98, -i * 20.74, 1.02 + rng() * .74, .83 + .53 * rng(), colors[3 - i % 4])
  }, (pivot, t) => {
    pivot.position.y = .126 * Math.sin(t * 1.81)
    pivot.rotation.z = .0062 * Math.cos(t * 1.9)
  })
  gulls(stage, 18)
}

export function buildWorld(group, chapter, length) {
  const stage = makeStage(group, chapter, length)
  if (chapter === 0) restaurant(stage)
  if (chapter === 1) market(stage)
  if (chapter === 2) marina(stage)
  stage.flush()
  return (t, dt) => {
    stage.clock.value = t
    for (const update of stage.animate) update(t, dt)
  }
}


