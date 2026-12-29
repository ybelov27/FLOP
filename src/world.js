import {loadAsset} from './assets.js'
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


function makeStage(group, chapter, length) {
  const rng = randomSequence(965 + chapter)
  const frame = new T.Object3D()
  const midpoint = new T.Vector3(), axis = new T.Vector3(), up = new T.Vector3(0, 1, 0)
  const clock = { value: 0 }
  const animate = []
  const batches = new Map()
  const standard = (opts = {}) => new T.MeshStandardMaterial({ roughness: .73, ...opts })

  const materials = {
    paint: standard(),
    wax: standard({ roughness: .27, metalness: .08 }),
    wood: standard({ roughness: .56 }),
    plaster: standard({ roughness: .98 }),
    gold: standard({ roughness: .31, metalness: .58 }),
    iron: standard({ roughness: .39, metalness: .41 }),
    glow: standard({ emissive: 0xffb34d, emissiveIntensity: .94 }),
    windowGlass: standard({ roughness: .16, metalness: .24, emissive: 0x163343, emissiveIntensity: .21 }),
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
    hawser: new T.CylinderGeometry(1, 1, 1, 8, 1, true),
    column: new T.CylinderGeometry(1, 1, 1, 14),
    rod: new T.CylinderGeometry(1, 1, 1, 7),
    cone: new T.ConeGeometry(1, 1, 16),
    coil: new T.TorusGeometry(1, .163, 6, 19),
    tube: new T.TorusGeometry(1, .22, 8, 24),
    plane: new T.PlaneGeometry(),
    pennant,
  }
  if (chapter > 0) {
    const uv = shapes.hawser.attributes.uv
    for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getY(j) * 1.42, uv.getX(j))
    const ropeUV = shapes.coil.attributes.uv
    for (let j = 0; j < ropeUV.count; j++) ropeUV.setX(j, ropeUV.getX(j) * 1.53)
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
  // Keep instances ordered by the far edge of their bounds. Once the entire
  // item is behind even the widest camera shot, trim only the draw count.
  // The GPU buffers and full bounds stay intact for a checkpoint restart.
  const slices = []
  const shadeCasters = new Set([
    'paint', 'wood', 'iron', 'textile', 'linen', 'sailcloth', 'walnut', 'alloy',
    'enamel', 'metalSheet', 'veneer', 'chrome', 'weathered', 'cloth', 'painted',
  ])
  if (chapter) shadeCasters.add('plaster')
  function flush(target = group) {
    const color = new T.Color(), bounds = new T.Sphere()
    for (const { shape, finish, transforms, tints } of batches.values()) {
      const geometry = shapes[shape]
      if (!geometry.boundingSphere) geometry.computeBoundingSphere()
      const mesh = new T.InstancedMesh(geometry, materials[finish], transforms.length)
      mesh.name = 'Scenery ' + finish + ' ' + shape
      const order = transforms.map((matrix, i) => {
        bounds.copy(geometry.boundingSphere).applyMatrix4(matrix)
        return { i, end: bounds.radius - bounds.center.z }
      }).sort((a, b) => b.end - a.end)
      for (let i = 0; i < order.length; i++) {
        const id = order[i].i
        mesh.setMatrixAt(i, transforms[id])
        mesh.setColorAt(i, color.setHex(tints[id]))
      }
      mesh.castShadow = shadeCasters.has(finish) || shape === 'model-palm-botanical'
      mesh.receiveShadow = !['glow', 'shade', 'frosted', 'contact', 'lampPool', 'bulb'].includes(finish)
      mesh.matrixAutoUpdate = false
      mesh.computeBoundingSphere()
      target.add(mesh)
      if (target === group || target.position.z === 0) {
        slices.push({ mesh, end: Float32Array.from(order, item => item.end) })
      }
    }
    batches.clear()
  }
  function trim(distance) {
    const cutoff = distance - 23
    for (const { mesh, end } of slices) {
      let count = mesh.count
      while (count > 0 && end[count - 1] < cutoff) count--
      while (count < end.length && end[count] >= cutoff) count++
      mesh.count = count
      mesh.visible = count > 0
    }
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
  return { group, length, rng, shapes, materials, animate, put, box, orb, line, tube, shadow, rig, flush, clock, trim }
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
export function sceneryFinish(name) {
  return scenery.finishes[name]
}

// Cinematics share the exact geometry and material resources used by the set.
export function modelGroup(name) {
  const group = new T.Group()
  group.name = name
  for (const { geometry, finish } of scenery.models.get(name) ?? []) {
    const mesh = new T.Mesh(geometry, scenery.finishes[finish])
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

let ready
export function loadScenery() {
  if (!ready) ready = loadWorldModels()
  return ready
}

async function loadWorldModels() {
  const textures = new T.TextureLoader(), loader = new GLTFLoader()
  async function surface(name, metalness, strength, folder = 'world') {
    const maps = await Promise.all(['', '-n', '-r'].map(s => loadAsset(textures, './models/' + folder + '/' + name + s + '.webp')))
    for (const texture of maps) {
      texture.wrapS = texture.wrapT = T.RepeatWrapping
      texture.anisotropy = 8
    }
    const [map, normalMap, roughnessMap] = maps
    map.colorSpace = T.SRGBColorSpace
    scenery.finishes[name] = new T.MeshStandardMaterial({
      metalness, roughness: 1, map, normalMap, roughnessMap,
      normalScale: new T.Vector2(strength, strength),
    })
  }
  const [kitchen, coast] = await Promise.all([
    loadAsset(loader, './models/world-kitchen.glb'), loadAsset(loader, './models/world-coast.glb'),
    surface('alloy', .82, .74), surface('walnut', .02, .86),
    surface('glaze', .02, .76), surface('quarry', .03, .73),
    surface('ashlar', .01, .79), surface('stucco', .02, .81),
    surface('weathered', .01, .69), surface('basalt', .02, .81),
    surface('linen', 0, .71), surface('dune', .03, .79), surface('rope', 0, .84, 'props'),
  ])
  const finishes = scenery.finishes
  for (const model of [...kitchen.scene.children, ...coast.scene.children]) {
    const parts = []
    model.traverse(mesh => {
      if (!mesh.isMesh) return
      // Restore bottom-left UVs for the external maps shared with Three
      // primitives. GLTFLoader expects embedded textures with top-left UVs.
      const uv = mesh.geometry.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
      const name = mesh.material.name
      const material = finishes[name] ?? mesh.material
      material.color.setHex(0xffffff)
      material.name = name
      material.vertexColors = true
      if (name === 'bulb') {
        material.emissive.setHex(0xffba66)
        material.emissiveIntensity = 2.1
      }
      if (['botanical', 'weathered', 'linen'].includes(name)) material.side = T.DoubleSide
      finishes[name] = material
      parts.push({ shape: 'model-' + model.name + '-' + name, finish: name, geometry: mesh.geometry })
    })
    scenery.models.set(model.name, parts)
  }
  finishes.sailcloth = finishes.linen.clone()
}

function installModels(stage) {
  const { materials, shapes, put, clock } = stage
  Object.assign(materials, scenery.finishes)
  for (const parts of scenery.models.values()) {
    for (const part of parts) shapes[part.shape] = part.geometry
  }
  function copy(key, fallback, useColors = false) {
    const material = (materials[key] ?? fallback).clone()
    material.vertexColors = useColors
    return material
  }
  materials.metalSheet = copy('alloy', materials.iron)
  materials.veneer = copy('walnut', materials.wood)
  materials.plaster = copy('stucco', materials.plaster)
  materials.wood = copy('weathered', materials.wood)
  materials.seawall = copy('ashlar', materials.plaster)
  materials.canvas = copy('linen', materials.paint)
  materials.canvas.side = T.DoubleSide
  materials.cloth = copy('canvas', materials.canvas, true)
  materials.rope ??= materials.wood
  materials.glaze ??= materials.paint
  materials.quarry ??= materials.plaster
  materials.sand = copy('dune', materials.plaster, true)
  materials.sand.side = T.DoubleSide
  materials.botanical = copy('botanical', materials.leaf, true)
  materials.botanical.onBeforeCompile = shader => {
    shader.uniforms.uClock = clock
    shader.vertexShader = 'uniform float uClock;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float phase = uClock * 1.79 + instanceMatrix[3].z * .82 + position.x;
       float sway = .008 + smoothstep(1.5, 7.5, position.y) * .047;
       transformed.z += sway * sin(phase);
       transformed.y += sway * cos(phase * 1.6);`,
    )
  }
  stage.place = (name, x, y, z, yaw = 0, size = 1, color = 0xffffff, rx = 0, rz = 0) => {
    const scale = Array.isArray(size) ? size : [size, size, size]
    for (const { shape, finish } of scenery.models.get(name) ?? []) {
      const tint = finish === 'botanical' || ((name === 'sunbed' || name === 'sails') && finish !== 'sailcloth') ? 0xffffff : color
      put(shape, finish, tint, x, y, z, ...scale, rx, yaw, rz)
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
  // Leave a physical opening in the wall for the two-way service doors.
  box('plaster', 0x817867, 0, 8.54, end, 27, 7.19, .39)
  box('iron', 0x282b2b, 0, 5.06, end + .29, 9.1, .39, .69)
  for (const s of sides) {
    box('plaster', 0x817867, s * 8.89, .73, end, 9.22, 8.51, .39)
    put('plane', 'glaze', 0xd3c8ae, s * 8.28, -.29, end + .22, 8, 8, 1)
    box('iron', 0x282b2b, s * 4.42, .69, end + .29, .32, 8.49, .69)
    line('iron', 0x9c8568, [s * 5.28, -3.49, end + .64], [s * 5.28, 11.43, end + .64], .094)
    for (const y of [-2.65, .57, 4.12]) {
      tube('metalSheet', 0xc7bfb4, s * 4.26, y, end + .64, .112, .57)
    }
  }
  box('iron', 0x182321, 0, 6.1, end + .52, 3.87, 1.19, .43)
  put('plane', 'exit', 0xffffff, 0, 6.1, end + .76, 3.65, 1.02, 1)
}

function deliveryDoors(stage) {
  const { group, length, box, put, flush, materials, animate } = stage
  const end = -length - 15
  flush()
  const doors = sides.map(s => {
    const pivot = new T.Group()
    pivot.name = 'Delivery hinge'
    pivot.position.set(4.26 * s, 0, end + .61)
    const x = -2.13 * s
    box('paint', 0x365958, x, .68, 0, 4.25, 8.36, .32)
    box('iron', 0x1c2624, -4.218 * s, .68, 0, .09, 8.36, .364)
    for (const face of sides) {
      box('metalSheet', 0xc7c0b2, x, -2.69, .182 * face, 4.14, 1.42, .061)
      box('metalSheet', 0xc7c0b2, x, .34, .182 * face, 4.14, .71, .061)
      box('iron', 0x1c2624, x, 2.41, .188 * face, 1.91, 2.42, .17)
      put('plane', 'frosted', 0xffe8c3, x, 2.41, .29 * face, 1.61, 2.09, 1, 0, face === 1 ? 0 : PI)
    }
    flush(pivot)
    group.add(pivot)
    return pivot
  })

  // Reuse Porto Limone's actual awning, fruit, greenery and window meshes.
  // Hide this small exterior set while the doors are shut.
  const outside = new T.Group()
  outside.name = 'Porto Limone loading bay'
  outside.position.set(-4.08, -2.37, end + .78)
  outside.rotation.y = -PI / 2
  marketAssets(stage)
  marketHouse(stage, -1, 0, 0, 'fruit')
  fruitStall(stage, -1, 0, 0)
  marketHouse(stage, -1, -12, 4, 'garden')
  stage.place('planter', -9.23, -.42, -5.36, 1)
  stage.place('olive', -9.23, .91, -5.36, 1)
  bunting(stage, [-7.3, 7.2, -11], [-8.16, 6.9, 8], 1.65, 13)
  box('seawall', 0xfceacc, -13.5, -.86, 0, 15.9, .88, 35)
  flush(outside)
  group.add(outside)
  for (const mesh of outside.children) {
    mesh.castShadow = false
    mesh.receiveShadow = false
    if (!mesh.material.isMeshStandardMaterial) continue
    const sunlit = mesh.material.clone()
    sunlit.onBeforeCompile = mesh.material.onBeforeCompile
    sunlit.color.multiplyScalar(4.7)
    mesh.material = sunlit
  }
  const spill = new T.Mesh(new T.PlaneGeometry(12.5, 18), new T.MeshBasicMaterial({
    color: 0xffd592, map: materials.shade.map, transparent: true,
    blending: T.AdditiveBlending, depthWrite: false,
  }))
  spill.rotation.x = -PI / 2
  spill.position.set(.45, -3.47, end + .57)
  const haze = new T.Mesh(new T.PlaneGeometry(18, 13), new T.MeshBasicMaterial({
    color: 0xffe7bf, transparent: true, blending: T.AdditiveBlending, depthWrite: false,
  }))
  haze.position.set(-1.42, .7, end - 4.46)
  group.add(spill, haze)
  animate.push((t, dt, shot) => {
    const progress = T.MathUtils.smoothstep(shot, 3.5, 4.45)
    doors[0].rotation.y = 1.67 * progress
    doors[1].rotation.y = -1.59 * T.MathUtils.smoothstep(shot, 3.53, 4.4)
    outside.visible = haze.visible = spill.visible = progress > 0
    spill.scale.x = .17 + .83 * progress
    spill.material.opacity = .85 * progress
    haze.material.opacity = progress * (.147 + .99 * Math.sin(progress * PI))
  })
}

// The photo camera can orbit behind the prep board. Close that side of the
// kitchen with the counter and empty tank from Finn's opening scene.
function backCounter({ place, box, put, line, orb, shadow, materials }) {
  const steel = 0x3a3932
  box('plaster', 0x907960, 0, 4.22, 12.08, 27, 15.76, .4)
  for (const x of [-8, 0, 8]) {
    put('plane', 'glaze', 0xdcd3bd, x, .24, 11.82, 8.01, 8, 1, 0, PI)
    put('plane', 'frosted', 0xffebcd, x, 7.53, 11.78, 7.95, 6.39, 1, 0, PI)
    for (const u of [-4, -1.33, 1.33, 4]) {
      box('iron', steel, x + u, 7.53, 11.67, Math.abs(u) === 4 ? .27 : .117, 6.63, .28)
    }
  }
  for (const y of [4.3, 6.81, 9.06, 10.78]) box('iron', steel, 0, y, 11.58, 24.67, .16, .29)
  box('veneer', 0x8b7656, 0, 4.15, 11.5, 24.9, .22, .8)
  box('veneer', 0x735139, -4, 7.29, 8.94, 8.32, .47, .58)
  place('butcher', -4, -3.49, 9.56, PI)
  place('prep', 4, -3.49, 9.56, PI)
  for (const s of sides) {
    place('lamp', -4 + 1.88 * s, 2.96, 8.94, PI)
    put('plane', 'lampPool', 0xffdb98, -4 + 1.88 * s, .496, 8.94, 3.75, 3.25, 1, -PI / 2)
    shadow(4 * s, -3.482, 9.54, 9.11, 5.72)
  }
  place('pantry', -4.48, .48, 10.73, PI, .93)
  place('plates', -2.18, .48, 8.53, PI)
  place('bowls', -4.46, .48, 8.71, PI + .07, .91)
  place('utensils', -6.78, .48, 8.88, PI - .16, .93)
  place('trays', -5.49, -2.435, 9.47, PI + .05)
  place('bowls', -2.24, -2.435, 9.43, PI)
  place('cruet', 7.14, .48, 9.53, PI - .54, .79)

  const tint = canvas(384, 192, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#d8fff3')
    g.addColorStop(.19, '#399d9a')
    g.addColorStop(1, '#083b40')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    const random = randomSequence(56)
    for (let i = 0; i < 165; i++) {
      const x = (i % 2 ? .81 : .09) * w + (random() - .5) * 58, y = h * random()
      ctx.strokeStyle = '#edfffda6'
      ctx.beginPath()
      ctx.arc(x, y, .48 + 2.28 * random() ** 4, 0, TAU)
      ctx.stroke()
    }
  })
  materials.tank = new T.MeshStandardMaterial({ map: tint, emissiveMap: tint, emissive: 0x85fbff, emissiveIntensity: .88 })
  materials.tankGlass = new T.MeshStandardMaterial({
    transparent: true, depthWrite: false, opacity: .31, roughness: .12, metalness: .33, envMapIntensity: 2.4,
  })
  const cx = 3.29, cz = 9.48
  put('plane', 'tank', 0x89c6ce, cx, 1.95, cz + 1.33, 5.66, 2.64, 1, 0, PI)
  box('tankGlass', 0x64ddea, cx, 1.91, cz, 5.68, 2.52, 2.67)
  for (const s of sides) {
    for (const f of sides) box('iron', steel, cx + 2.81 * s, 2, cz + 1.33 * f, .1, 2.84, .1)
    line('metalSheet', 0xd9c9b3, [cx + 2.08 * s, 3.49, cz], [cx + 2.08 * s, 3.69, cz], .08)
  }
  for (const y of [.59, 3.37]) box('iron', 0x1b2829, cx, y, cz, 5.85, .22, 2.85)
  box('metalSheet', 0x79837b, cx, 3.69, cz, 4.32, .07, .13)
  box('plaster', 0x947d54, cx, .73, cz, 5.56, .12, 2.58)
  for (let i = 0; i < 16; i++) {
    const size = .18 + .27 * (1 + Math.cos(1.13 * i))
    orb('iron', i % 2 ? 0x596051 : 0x76664d, cx + 2.07 * Math.sin(i * 2.25),
      .76, cz + .61 * Math.cos(i), size, size * .74, size * .92, 0, i, .24 * Math.sin(i))
  }
  for (const s of sides) for (let i = -3; i <= 3; i++) {
    const h = 1.83 - Math.abs(i) * .25
    orb('iron', 0x427e4d, cx + 1.82 * s - .12 * i, .83 + h * .43, cz,
      .101, h * .53, .36, 0, i, .24 * i)
  }
}

function restaurant(stage) {
  const { length, put, box, shadow, line, rng } = stage
  const { place } = stage
  kitchenGraphics(stage)
  const count = Math.ceil((length + 20) / 8)
  restaurantShell(stage, count)
  backCounter(stage)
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
        shelf('stockpot', .558, 2.34 * s, -.041, .18, 1.17)
        shelf('wok', .588, -1.56 * s, .57, -1.14)
        steamOrigins.push([x, 2.71, z + 2.34 * s])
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
          shelf('shelf', 3.52, 0, -.31)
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
        for (const b of sides) line('metalSheet', 0xcfc5b7, [post, 2.67, z + b * 3.13], [post, 7.23, z + b * 3.13], .044)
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
  deliveryDoors(stage)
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

function stonePines({ rng, place }, x, y, z, count) {
  for (let i = 0; i < count; i++) {
    const a = x + 3.19 * (rng() - .5), b = z + 3.49 * (rng() - .5)
    place('cypress', a, y, b, i * 2.1, [.83, .88 + .44 * rng(), .93])
  }
}

function shutters(stage, s, x, y, z, paint, balcony) {
  const { box } = stage
  box('paint', 0xffe2af, x - s * .08, y + 1.14, z, .21, 2.56, 1.99)
  box('windowGlass', 0x254253, x - s * .22, y + 1.16, z, .13, 2.28, 1.68)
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
  stage.place('geraniums', x - s * 2.12, y + .63, z, -s * PI / 2)
}


function quay({ shapes, materials }) {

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

function marketHouse(stage, s, z, id, type) {
  const { put, box, rng, line } = stage
  const colors = [0xe6b37c, 0xcc8568, 0xc8d9cf, 0xd3a083, 0xffe1b6, 0xb97849, 0xc99b80, 0xe8bb87]
  const trims = [0x367062, 0x234d56, 0x3e536a, 0x395743]
  const front = (type === 'courtyard' ? 18.71 : 13.25) + rng() * 1.5, x = s * front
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
    put('arch', 'windowGlass', 0x224054, x - .26 * s, -.41, p, 2.87, 3.99, 1, 0, -s * PI / 2)
    box('wood', trim, x - .3 * s, 1.58, p, .14, 4, .14)
    box('wood', trim, x - .3 * s, 2.46, p, .14, .15, 2.8)
    for (let j = 0; j < floors; j++) shutters(stage, s, x, 4.95 + j * 3.85, p, trim, (i + j + id) % 3 === 0)
  }
  if (type === 'fruit') marketCanopy(stage, s, x, z, id)
}
function marketCanopy(stage, s, x, z, id) {
  const { put, line, box } = stage
  const fabric = [0xa33e30, 0x1f5b65, 0xc68034, 0x315e4b][id % 4]
  const edge = s * (8.55 + .61 * stage.rng())
  const awningLength = Math.abs(x - edge)
  const top = 3.04 + .38 * stage.rng()
  const yaw = s > 0 ? 0 : PI
  for (let i = 0; i < 9; i++) {
    const tint = i % 2 ? 0xf9edda : fabric, p = z - 3.84 + .96 * i
    put('canopy', 'cloth', tint, edge, top, p, awningLength, 4.31 - top, .961, 0, yaw)
    put('valance', 'cloth', tint, edge, top, p, 1, .52, .963, 0, yaw)
  }
  for (const b of sides) {
    const p = z + b * 4.26
    line('iron', 0x4c4033, [edge, -.42, p], [edge, top, p], .054)
    line('iron', 0x4c4033, [edge, top - 1.15, p], [edge + s * 1.59, top + .21, p], .043)
    line('iron', 0x4c4033, [edge, top, p], [x, 4.25, p], .071)
  }
  box('wood', 0x956e3e, edge + s * .17, top - .09, z, .11, .095, 8.78)
}

function fruitStall(stage, s, z, id) {
  const { box, put, shadow, place } = stage
  const x = s * 10.39, yaw = -s * PI / 2
  const fruit = [0xe6781c, 0xc4411b, 0x8eac38, 0xf9bf2a, 0x993532]
  shadow(x, -.42, z, 4.4, 9.92)
  box('wood', 0xa68962, x, .328, z, 2.57, .21, 8.15)
  for (const b of sides) {
    box('wood', 0xad8961, x + b * 1.05, .12, z, .16, .36, 7.92)
    for (const q of [-3.72, 0, 3.72]) {
      box('wood', 0xb98853, x + b * .98, -.03, z + q, .16, .79, .21)
    }
  }
  for (let j = -1; j <= 1; j++) {
    const p = z + j * 2.63, k = (id + j + 1) % 5
    const tilt = (j * .01 + .03) * Math.sin(id)
    place('fruitcrate', x, .41, p, yaw + tilt)
    place(k === 3 ? 'lemon' : 'citrus', x, .41, p, yaw + tilt, 1, fruit[k])
    box('wood', 0xad9c77, x - s * 1.23, .933, p, .113, .546, .952)
    put('plane', 'price', 0xffffff, x - s * 1.293, .929, p, .854, .464, 1, 0, yaw)
  }
  if (id % 2) {
    place('fishbox', s * 12.14, -.41, z + 4.69, yaw + .22, .75)
    place('fishbox', s * 12.14, .56, z + 4.69, yaw - .11, .75)
  }
}

function quayWall(stage, s, z, dock) {
  const { box, tube, put, line, place } = stage
  const edge = dock ? 12.7 : 8.19
  const w = 20.5 - edge
  box('seawall', 0xffffff, s * (edge + w / 2), -2.31, z, w, 3.3, 12)
  box('quarry', 0xfbe9c7, s * (edge + w / 2), -.55, z, w, .26, 12)
  for (let j = -2; j <= 2; j++) {
    const tint = j % 2 ? 0xffdfa8 : 0xe7c79d
    box('plaster', tint, s * edge, -.633, z + j * 2.4, .471, .43, 2.334)
  }
  const post = 8.22 * s, p = z - 5.41
  tube('wood', 0x775637, post, -1.56, p, .247, 5.08)
  for (const h of [.86, -.36, -2.89]) tube('iron', 0x4c4035, post, h, p, .269, .14)
  for (let j = 0; j < 4; j++) tube('wood', 0xddc9a4, post, .29 + .096 * j, p, .304, .086)
  if (!dock) return
  place('dory', s * 10.43, -3.31, z, s * .022, .994)
  // The first bay runs up to the bridge, with no next pier to tie off to.
  const mooring = z === 8 ? z + 5.39 : z + 6.59
  if (z === 8) {
    tube('wood', 0x775637, post, -1.56, mooring, .247, 5.08)
    tube('iron', 0x4c4035, post, .86, mooring, .269, .14)
  }
  line('wood', 0xc9b898, [s * 10.43, -1.74, z + 4.15], [post, .41, mooring], .038)
  line('wood', 0xc9b898, [s * 10.41, -1.91, z - 3.96], [post, .44, p], .038)
  for (const b of sides) {
    line('iron', ink, [s * 12.43, .47, z + b * .56], [s * 12.43, -3.48, z + b * .56], .056)
    line('iron', ink, [s * 12.43, .47, z + b * .56], [s * 12.96, -.41, z + b * .56], .056)
  }
  for (let j = 0; j < 6; j++) {
    line('iron', 0x52443b, [s * 12.43, -.78 - .51 * j, z - .56], [s * 12.43, -.78 - .51 * j, z + .56], .052)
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

function marketAssets({ shapes, materials }) {
  const arch = new T.Shape()
  arch.moveTo(-.5, 0)
  arch.lineTo(-.5, .66)
  arch.bezierCurveTo(-.5, 1.12, .5, 1.12, .5, .66)
  arch.lineTo(.5, 0)
  arch.closePath()
  shapes.arch = new T.ShapeGeometry(arch, 12)
  shapes.canopy = patch(7, 5, (u, v) => {
    const dip = Math.sin(PI * u) * (.18 + .04 * Math.sin(TAU * v))
    return [u, u - dip, v - .5, .79 + .17 * Math.cos(PI * v)]
  })
  shapes.valance = patch(3, 9, (u, v) => {
    return [-.049 * u * Math.sin(TAU * v), -u * (.74 + .24 * Math.sin(PI * v)), v - .5, .81 + .14 * Math.cos(PI * v)]
  })
  const chalk = canvas(192, 104, (ctx, w, h) => {
    ctx.fillStyle = '#20332f'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#eadfca'
    ctx.font = 'italic bold 62px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.fillText('2,50', 96, 76)
  })
  materials.price = new T.MeshStandardMaterial({ map: chalk, roughness: .94 })
}

// A smaller bridge ties off the canal behind the starting crate. Reuse the
// original extruded arch in the opposite direction and keep the tower unique.
function canalEntrance(stage) {
  const { box, put, place } = stage
  const z = 14.08
  put('bridge', 'plaster', 0xd4936d, 0, 0, z, 1, .97, 1)
  box('plaster', ivory, 0, 6.07, z + 1.68, 32.1, .44, 3.83)
  box('plaster', ivory, 0, 7.42, z, 32, .22, .51)
  for (let i = -15; i <= 15; i++) box('plaster', 0xfbd199, i, 6.86, z, .36, 1.28, .39)
  for (let i = 0; i < 25; i++) {
    const a = PI * i / 24
    box('plaster', i % 2 ? 0xf7d09d : ivory, Math.cos(a) * 8.52,
      -1.04 + Math.sin(a) * 6.01, z - .15, .97, .78, .51, 0, 0, a)
  }
  for (const s of sides) {
    place('headland', s * 22, -4.46, 39, -s, [24, s === 1 ? 14 : 19, 24], 0x789982)
    box('iron', ink, s * 11, 6.12, z - .27, .13, .12, .8)
    box('seawall', 0xe0c29f, s * 18.26, -2.11, z + 1.69, 4.53, 3.72, 3.48)
  }
  place('sloop', 2.63, -3.46, 22, 1.12, .83)
  place('sails', 2.63, -3.46, 22, 1.12, .83, 0xae5029)
  bunting(stage, [-11, 6.02, z - .55], [11, 6.16, z - .62], 1.9, 17)
}

function market(stage) {
  const { length, place, shadow } = stage
  quay(stage)
  marketAssets(stage)
  const rows = [
    ['garden', 'cafe', 'fruit', 'dock', 'courtyard', 'fruit', 'fruit', 'dock', 'courtyard', 'cafe', 'fruit', 'garden'],
    ['dock', 'fruit', 'garden', 'fruit', 'dock', 'cafe', 'garden', 'fruit', 'dock', 'fruit', 'courtyard', 'garden'],
  ]
  const bays = Math.ceil((length + 28) / 12)
  for (let i = 0; i < bays; i++) {
    const z = 8 - i * 12
    for (const s of sides) {
      const id = i + (s === 1 ? 2 : 0)
      const row = rows[s === 1 ? 1 : 0]
      const type = row[i % row.length]
      quayWall(stage, s, z, type === 'dock')
      marketHouse(stage, s, z, id, type)
      if (type === 'cafe') cafe(stage, s, z, id)
      if (type === 'fruit') fruitStall(stage, s, z, id)
      if (type === 'garden') {
        for (const b of sides) {
          const x = s * (10.03 + .31 * b), p = z + b * 2.05
          shadow(x, -.42, p, 3.32, 3.59)
          place('planter', x, -.42, p, id)
          if (b < 0) place('olive', x, .91, p, id)
          else place('geraniums', x, 1.166, p, -s * PI / 2, [.68, .91, 1.67])
        }
      } else if (type === 'courtyard') {
        stonePines(stage, s * 15.38, -.43, z, 4)
        cafe(stage, s, z, id)
      }
    }
    if (i % 3 === 0) bunting(stage, [-12.22, 12.11, z - 4.31], [12.22, 13.09, z - 8.95], 1.73, 17)
  }
  marketBridge(stage, -length - 18)
  canalEntrance(stage)
  horizon(stage)
  gulls(stage, 14)
}

function horizon({ length, rng, place }) {
  for (let i = -5; i <= 5; i++) {
    const h = 7.8 + 8.8 * rng()
    place('headland', i * 18, -4.71, -length - 58 - 19 * rng(), i, [18, h, 21], i % 2 ? 0x82a48c : 0x598875)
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
  const shore = t => 1 + .045 * Math.sin(3 * t) + .021 * Math.cos(5 * t) + .018 * Math.cos(9 * t - .62)
  shapes.sandbar = patch(54, 21, (u, v) => {
    const t = u * TAU, r = v * shore(t)
    const dry = 1 - .42 * T.MathUtils.smoothstep(v, .842, .976)
    const dune = 1 - Math.pow(v, 4) + .12 * Math.sin(3 * t + .41) * Math.sin(PI * v) * v
    return [r * Math.cos(t), dune, r * Math.sin(t), dry, dry, dry]
  })
  const { uv, position } = shapes.sandbar.attributes
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 1.4 * position.getX(i), 2.17 * position.getZ(i))
  shapes.surf = patch(54, 4, (u, v) => {
    const t = u * TAU, r = (v * .163 + .941) * shore(t)
    return [r * Math.cos(t), 0, r * Math.sin(t)]
  })
  materials.surf = new T.MeshBasicMaterial({
    transparent: true, opacity: .78, depthWrite: false, side: T.DoubleSide,
    map: canvas(768, 128, (ctx, w, h) => {
      const rng = randomSequence(34214)
      const image = ctx.createImageData(w, h)
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const a = i / w * TAU, t = 1 - j / h
        const wave = Math.sin(21 * a) * .065 + Math.sin(43 * a + .7) * .047 + Math.cos(31 * a) * .052
        const foam = (t - .34 - wave - rng() * .09)
        const crest = Math.exp(-foam * foam * 235)
        const edge = 1 - T.MathUtils.smoothstep(t, .15, .96)
        const k = (j * w + i) * 4
        image.data[k] = image.data[k + 1] = image.data[k + 2] = 255
        image.data[k + 3] = 255 * (crest * .65 + edge * rng() ** 2 * .71)
      }
      ctx.putImageData(image, 0, 0)
    }),
  })
  materials.surf.onBeforeCompile = shader => {
    shader.uniforms.uClock = clock
    shader.vertexShader = 'uniform float uClock;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       transformed.xz *= 1.0 + .016 * sin(2.6 * uClock + position.z * 8.0 + instanceMatrix[3].z * .33);`,
    )
  }
}

function parasol({ put, tube, shadow, line }, x, y, z, tint) {
  shadow(x, y, z, 4.54, 4.32)
  tube('wood', 0xbf8e58, x, y + 1.86, z, .067, 3.82)
  tube('gold', 0xb28349, x, y + 3.84, z, .119, .21)
  for (let j = 0; j < 8; j++) {
    const a = j * PI / 4
    put('umbrella', 'cloth', j % 2 ? ivory : tint, x, y + 2.78, z, 2.47, 1.04, 2.47, 0, a)
    line('wood', 0xb79067, [x, y + 3.71, z], [x + Math.cos(a) * 2.42, y + 2.73, z + Math.sin(a) * 2.42], .026)
  }
}

function lighthouse(stage, x, z) {
  const { box, tube, put, line, shapes, materials, rig, rng } = stage
  for (let j = 0; j < 24; j++) {
    const phi = j * TAU / 24
    const h = 1.6 + 2.1 * rng()
    stage.place('boulder', x + 5.86 * Math.cos(phi), -2.49, z + 5.81 * Math.sin(phi), phi, [2.35, h, 2.77], j % 2 ? 0x957869 : 0x755f54, .41, .16)
  }
  stage.place('boulder', x, -2.76, z, 0, [6.45, 5.17, 6.47], 0xb49b82)
  for (let j = 0; j < 5; j++) {
    const r = 2.77 - j * .21
    shapes['tower' + j] = new T.CylinderGeometry(r - .21, r, 2.38, 27)
    put('tower' + j, 'plaster', j % 2 ? 0xe43f29 : ivory, x, 2.12 + j * 2.36, z, 1, 1, 1)
    box('windowGlass', ink, x, 2.26 + j * 2.36, z + r - .14, .46, 1.28, .26)
    box('windowGlass', ink, x + r - .14, 2.26 + j * 2.36, z, .26, 1.28, .46)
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

function dunes(stage) {
  const { rng, place, put } = stage
  for (let i = 0; i < 5; i++) {
    const z = 5 - i * 22.5, x = -18.7 + .52 * Math.sin(i * 4)
    const span = 9.43 + .59 * Math.cos(i * 4)
    put('sandbar', 'sand', 0xfff2df, x, -3.84, z, span, 3.1, 15.72)
    put('surf', 'surf', 0xf3faf2, x, -3.448, z, span, 1, 15.72)
    for (const s of sides) {
      place('palm', x + rng(), -1.16, z + s * (5.1 + rng() * 2.61), rng() * .7 + s, .88 + rng() * .41)
      if (i !== 3) place('palm', x - 3.49 - rng(), -1, z + s * 3.74, PI + .94 * rng(), .73 + rng() * .54)
      for (let j = 0; j < 9; j++) {
        const r = .45 + .82 * rng()
        const dx = 1.12 + 5.35 * rng(), dz = 3.84 + 3.46 * rng()
        const h = -.73 - 3.1 * (Math.hypot(dx / span, dz / 15.72) ** 4)
        place('beachgrass', x + dx, h, z + dz * s, j, r)
      }
      for (let j = 0; j < 12; j++) {
        const r = .33 + 1.37 * rng(), a = -11.15 + 2.13 * (rng() - .5)
        place(j % 3 ? 'rubble' : 'boulder', a, -3.38, z + (6.17 + 5.69 * rng()) * s, rng() * TAU,
          [r, r * (1.14 + .76 * rng()), r * 1.46], j % 2 ? 0xb9aca4 : 0xdfccb0, .16 * s, .17 * s)
      }
    }
    if (i === 2) {
      place('lifeguard', x + 3.13, -1.074, z, PI / 2)
      put('tube', 'wax', 0xb04222, x + 5.94, 2.89, z + 1.65, .456, .456, .456, 0, PI / 2)
    } else if (i === 3) {
      place('dory', x + 4.82, -.85, z, -.37, .87, 0xffebdb, .06, .12)
      place('fishbox', x + 1.77, -.75, z + .66, .42, .84)
    } else {
      const tint = [0x844e40, 0x305c65, 0x9a6d42, 0xc67753, 0x515d56][i]
      parasol(stage, x + 3.12, -.835, z + .41, tint)
      for (const s of sides) {
        place('sunbed', x + 4.49, -.981, z + 1.684 * s, PI / 2 + s * .094, .96, tint)
      }
    }
  }
}

function boardwalk(stage) {
  const { box, tube, place, put, line } = stage
  for (let i = 0; i < 8; i++) {
    const z = 5 - i * 12.3
    box('wood', 0x5c4333, 17.24, -1.46, z, 4.02, .51, 12.3)
    for (let j = 0; j < 13; j++) {
      box('wood', j % 2 ? 0xd5a26e : 0xbd8a5a, 17.24, -1.11, z + (j - 6) * .947, 4.43, .21, .924)
    }
    for (const s of sides) {
      const u = 17.19 + s * 1.92
      tube('wood', 0x845d46, u, -1.72, z, .299, 5.06)
      tube('iron', 0x544740, u, .74, z, .32, .19)
      for (let k = 0; k < 3; k++) {
        put('coil', 'rope', 0xe1bc90, u, .237 + k * .117, z, .339, .339, .339, PI / 2)
      }
      if (i < 7) {
        const pt = k => [u, .38 - 1.01 * Math.sin(PI * k / 8), z - 12.3 * k / 8]
        for (let k = 0; k < 8; k++) line('rope', 0xdfbc99, pt(k), pt(k + 1), .046, 'hawser')
      }
    }
    if (i === 2 || i === 5) put('tube', 'wax', 0xbb512e, 14.85, -.41, z, .65, .65, .65, 0, PI / 2)
    if (i === 1 || i === 4 || i === 7) {
      place('fishbox', 17.09, -.998, z - .4, .18, 1.12)
      place('fishbox', 17.61, -.998, z + 2.14, -.27, .96)
      place('fishbox', 17.09, .446, z - .4, -.097, 1.06)
    }
  }
}

function marina(stage) {
  const { rng, place, length, rig } = stage
  seaShapes(stage)
  dunes(stage)
  boardwalk(stage)
  for (const side of sides) {
    for (let j = 0; j < 8; j++) {
      const h = 9.14 + 21.24 * rng()
      place('headland', side * (54 + 17 * rng()), -4.57, 14 - j * 21.39, j,
        [18.9, h, 23.73], j % 2 ? 0xab9389 : 0x9f8872, .05, .11 * Math.sin(j))
    }
  }
  for (let j = 0; j < 10; j++) {
    place('boulder', 21.43 + 2.69 * j, -3.89, -length + 11.18, j, [3.58, 2.14 + 1.91 * rng(), 4.98], 0xb9a085, .13, .26)
  }
  place('headland', -33.5, -4.93, 37.4, .72, [23, 18, 25], 0xa38978)
  place('headland', 26.2, -4.58, 33.6, -.49, [18, 10, 21], 0x8f7963)
  lighthouse(stage, -16.6, -length - 17.21)
  rig(0, 0, 0, () => {
    const sailboat = (x, z, yaw, size, color) => {
      place('sloop', x, -3.51, z, yaw, size)
      if (color) place('sails', x, -3.51, z, yaw, size, color)
    }
    sailboat(-4.4, 19.62, 1.41, 1.17, 0xb66738)
    sailboat(11.82, -1.32, .19, .986, 0x395965)
    place('dory', 11.93, -3.45, -13.14, -.23, 1.07)
    sailboat(11.73, -27.72, -.092, .91)
    sailboat(11.49, -41.03, .289, 1.03, 0xb25d35)
    place('dory', 11.84, -3.47, -53.86, .18, .94)
    sailboat(11.83, -76.63, -.153, 1.121)
    sailboat(20.14, -length - 15.78, 1.06, 1.34, 0x9a4b3a)
    sailboat(-7.82, -length - 34.67, -1.45, .86, 0xce904f)
    for (let i = 0; i < 4; i++) {
      sailboat(27.18 + rng() * 6.98, -i * 25.74 - 8.84, 1.02 + rng() * .74, .83 + .53 * rng(), i % 2 ? 0x3d6475 : 0xb98042)
    }
  }, (pivot, t) => {
    pivot.position.y = .126 * Math.sin(t * 1.81)
    pivot.rotation.z = .0062 * Math.cos(t * 1.9)
  })
  gulls(stage, 18)
}

export function buildWorld(group, chapter, length) {
  const stage = makeStage(group, chapter, length)
  installModels(stage)
  if (chapter === 0) restaurant(stage)
  if (chapter === 1) market(stage)
  if (chapter === 2) marina(stage)
  stage.flush()
  return (t, dt, distance = 0, shot = 0) => {
    stage.trim(distance)
    stage.clock.value = t
    for (const update of stage.animate) update(t, dt, shot)
  }
}


