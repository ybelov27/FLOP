// Playable set pieces. All dimensions are in metres, with local y=0 at the
// landing plane. Combine each material's details in one indexed mesh so that
// garnishes and hardware don't each add a draw call.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const PI = Math.PI
const TAU = PI * 2
const { cos, sin } = Math
const sides = [-1, 1]
const white = 0xffffff
const materials = new Map()
const garnish = new Map()
const textureJobs = []
let kitchen

// Resolve every texture needed for the initial chapter before the first frame.
// GLTFLoader uses top-left UVs for imported maps; the rest of this file uses
// Three's bottom-left convention, so correct the atlas coordinates once here.
export async function preloadProps() {
  if (typeof document === 'undefined') return
  if (!kitchen) {
    for (const name of ['butcher', 'plank', 'salmon', 'rice', 'steel', 'skillet', 'garnish', 'nori', 'sand']) material(name)
    const model = new GLTFLoader().loadAsync('./models/props/garnish.glb')
    kitchen = Promise.all([model, ...textureJobs]).then(([gltf]) => {
      gltf.scene.traverse(mesh => {
        if (!mesh.isMesh) return
        const uv = mesh.geometry.attributes.uv
        for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
        garnish.set(mesh.name, mesh.geometry)
      })
    })
  }
  return kitchen
}

const finishes = {
  paint: { roughness: .55 },
  leaf: { roughness: .55, side: THREE.DoubleSide },
  satin: { roughness: .32, metalness: .16 },
  enamel: { roughness: .22, metalness: .08, clearcoat: .46, clearcoatRoughness: .21 },
  juice: { roughness: .26, clearcoat: .28, clearcoatRoughness: .16 },
  metal: { roughness: .24, metalness: .82 },
  iron: { roughness: .54, metalness: .52 },
  rubber: { roughness: .4, clearcoat: .16, clearcoatRoughness: .34 },
  butcher: { texture: 'butcher', relief: 1.09, clearcoat: .15, clearcoatRoughness: .56 },
  garnish: { texture: 'garnish', relief: .89, side: THREE.DoubleSide },
  steel: { texture: 'steel', relief: 1.02, metalness: .81 },
  skillet: { texture: 'skillet', relief: .57, metalness: .26 },
  salt: { roughness: .28, metalness: .09 },
  dew: { roughness: .093, metalness: .16, transparent: true, opacity: .37, depthWrite: false,
    clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.6 },
  nori: { texture: 'nori', relief: .89 },
  plank: { texture: 'plank', relief: 1.1 },
  sand: { texture: 'sand', relief: 1.2 },
  rice: { texture: 'rice', relief: .95 },
  salmon: { texture: 'salmon', relief: .74, clearcoat: .22, clearcoatRoughness: .28 },
  canvas: { texture: 'canvas', relief: .62, side: THREE.DoubleSide },
}

function material(name) {
  if (materials.has(name)) return materials.get(name)
  if (name === 'contact') {
    const mat = new THREE.MeshBasicMaterial({
      name: 'FLOP/contact', vertexColors: true, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    })
    materials.set(name, mat)
    return mat
  }
  const { texture, relief, ...options } = finishes[name]
  if (texture && typeof document !== 'undefined') {
    const loader = new THREE.TextureLoader()
    const load = suffix => {
      const url = './models/props/' + texture + suffix + '.webp'
      let map
      if (kitchen) map = loader.load(url)
      else textureJobs.push(new Promise((resolve, reject) => {
        map = loader.load(url, resolve, undefined, reject)
      }))
      map.wrapS = map.wrapT = THREE.RepeatWrapping
      map.anisotropy = 4
      return map
    }
    options.map = load('')
    options.map.colorSpace = THREE.SRGBColorSpace
    options.normalMap = load('-n')
    options.normalScale = new THREE.Vector2(relief, relief)
    options.roughnessMap = load('-r')
    if (texture === 'butcher') options.clearcoatRoughnessMap = options.roughnessMap
  }
  const Finish = options.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial
  const mat = new Finish({ name: 'FLOP/' + name, vertexColors: true, ...options })
  materials.set(name, mat)
  return mat
}

function vector([x, y, z]) {
  return new THREE.Vector3(x, y, z)
}

class Builder {
  constructor(w, d) {
    this.parts = new Map()
    this.frame = new THREE.Matrix4()
    this.seed = Math.floor(w * 947 + d * 2611)
  }

  random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  local([x, y, z], [rx, ry, rz], build, size = 1) {
    const parent = this.frame
    const local = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'))
    local.scale(new THREE.Vector3(size, size, size))
    local.setPosition(x, y, z)
    this.frame = parent.clone().multiply(local)
    build()
    this.frame = parent
  }

  add(finish, color, geometry, [x, y, z] = [0, 0, 0], angles) {
    if (angles) geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...angles, 'YXZ')))
    geometry.translate(x, y, z)
    geometry.applyMatrix4(this.frame)
    const n = geometry.attributes.position.count
    if (!geometry.index) geometry.setIndex(Array.from({ length: n }, (_, i) => i))
    if (!geometry.attributes.color) {
      const rgb = new THREE.Color(color)
      const data = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) rgb.toArray(data, i * 3)
      geometry.setAttribute('color', new THREE.BufferAttribute(data, 3))
    }
    if (!this.parts.has(finish)) this.parts.set(finish, [])
    this.parts.get(finish).push(geometry)
  }

  box(finish, color, pos, [w, h, d], radius = 0, angles, detail = 1) {
    const shape = radius ? new RoundedBoxGeometry(w, h, d, detail, radius) : new THREE.BoxGeometry(w, h, d)
    this.add(finish, color, shape, pos, angles)
  }

  oval(finish, color, pos, [rx, ry, rz], angles, segments = 10) {
    const shape = new THREE.SphereGeometry(1, segments, Math.max(4, Math.ceil(segments * .55)))
    this.add(finish, color, shape.scale(rx, ry, rz), pos, angles)
  }

  rod(finish, color, from, to, r, endRadius = r, sides = 10) {
    const a = vector(from)
    const b = vector(to)
    const axis = b.clone().sub(a)
    const length = axis.length()
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize())
    const shape = new THREE.CylinderGeometry(endRadius, r, length, sides)
    shape.applyQuaternion(quat)
    this.add(finish, color, shape, a.lerp(b, .5).toArray())
  }

  tube(finish, color, points, r, detail = 14, sides = 7) {
    const path = new THREE.CatmullRomCurve3(points.map(vector))
    this.add(finish, color, new THREE.TubeGeometry(path, detail, r, sides))
  }

  // Soft local ambient occlusion, including when shadows use a low-res map.
  contact(pos, rx, rz, opacity = .5) {
    const p = [0, 0, 0], uv = [0, 0], f = [], rgba = [.028, .012, .006, opacity]
    const steps = 14
    for (const scale of [.52, 1]) {
      for (let i = 0; i < steps; i++) {
        const angle = i * TAU / steps
        p.push(rx * scale * cos(angle), 0, rz * scale * sin(angle))
        uv.push(0, 0)
        rgba.push(.028, .012, .006, scale === 1 ? 0 : opacity * .51)
      }
    }
    for (let i = 0; i < steps; i++) {
      const a = i + 1, c = (i + 1) % steps + 1
      f.push(0, c, a, a, c, c + steps, a, c + steps, a + steps)
    }
    const shape = surface(p, uv, f)
    shape.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4))
    this.add('contact', white, shape, pos)
  }

  result(name) {
    const group = new THREE.Group()
    group.name = name
    for (const [key, parts] of this.parts) {
      const g = mergeGeometries(parts)
      const mesh = new THREE.Mesh(g, material(key))
      mesh.name = name + '/' + key
      mesh.castShadow = mesh.receiveShadow = key !== 'contact' && key !== 'dew'
      group.add(mesh)
    }
    return group
  }
}

function surface(points, uvs, faces) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(faces)
  g.computeVertexNormals()
  return g
}

// Sweep a profile around a rounded rectangle. Rows run from outside to inside.
// UVs are planar for continuous grain across the top and the rolled lip.
function rim(rows, detail = 8, caps = '') {
  const points = [], uvs = [], faces = []
  const count = 4 * (detail + 1)
  for (const [j, [w, d, radius, y]] of rows.entries()) {
    const r = Math.min(radius, w * .499, d * .499)
    for (let q = 0; q < 4; q++) {
      const cx = (q === 0 || q === 3 ? 1 : -1) * (w / 2 - r)
      const cz = (q < 2 ? 1 : -1) * (d / 2 - r)
      for (let k = 0; k <= detail; k++) {
        const angle = (q + k / detail) * PI / 2
        const x = cx + r * cos(angle), z = cz + r * sin(angle)
        points.push(x, y, z)
        uvs.push(.5 + x / rows[0][0], .5 - z / rows[0][1])
        if (j) {
          const a = j * count + q * (detail + 1) + k
          const b = j * count + (a + 1) % count
          faces.push(a - count, a, b, a - count, b, b - count)
        }
      }
    }
  }
  for (const end of caps) {
    const top = end === 't'
    const row = top ? rows.length - 1 : 0
    const offset = row * count
    const center = points.length / 3
    points.push(0, rows[row][3], 0)
    uvs.push(.5, .5)
    for (let i = 0; i < count; i++) {
      const j = offset + i
      points.push(points[j * 3], points[j * 3 + 1], points[j * 3 + 2])
      uvs.push(uvs[j * 2], uvs[j * 2 + 1])
      const a = center + i + 1, b = center + 1 + (i + 1) % count
      if (top) faces.push(center, b, a)
      else faces.push(center, a, b)
    }
  }
  return surface(points, uvs, faces)
}

// Curved leaves with a lighter rib, pinched tips and lifted, ruffled edges.
function leaf(b, color, pos, angles, length, width) {
  b.local(pos, angles, () => {
    const p = [], uv = [], f = []
    for (let j = 0; j <= 6; j++) {
      const t = j / 6
      const arch = sin(t * PI)
      for (let i = -1; i <= 1; i++) {
        const h = (.14 * arch - .045 * t + .07 * Math.abs(i) * arch) * length
        p.push(i * width * (.012 + .5 * arch ** .74), h, -length * t)
        uv.push(.5 + .5 * i, t)
        if (j && i > -1) {
          const a = j * 3 + i + 1
          f.push(a - 4, a - 3, a, a - 4, a, a - 1)
        }
      }
    }
    b.add('leaf', color, surface(p, uv, f))
    b.tube('leaf', 0xb9c852, [[0, .004, 0], [0, length * .12 + .004, -.45 * length],
      [0, length * .041, -.82 * length]], width * .022, 5, 4)
  })
}

// Plate garnish shares one atlas, including the herb veins, lemon juice
// vesicles, seeds and peppercorns. The compact GLB is editable in Blender.
function ingredient(b, name, pos, angle, size, tint = white) {
  const geo = garnish.get(name)
  if (!geo) return
  b.local(pos, [0, angle, 0], () => {
    b.add('garnish', tint, geo.clone())
    if (name === 'CitrusHalf') b.contact([0, .004, -.188], .63, .66, .86)
    if (name === 'CitrusSlice') b.contact([0, .005, -.01], .61, .64, .87)
    if (name === 'Basil') b.contact([0, .004, -.51], .58, .67, .43)
    if (name === 'Rosemary') b.contact([0, .002, -.52], .21, .68, .36)
    if (name === 'Peppercorn') b.contact([0, .042, 0], 1.6, 1.6, .67)
  }, size)
}

function prepStation(b, w, d) {
  const depth = d / 2
  b.box('steel', 0x666665, [0, -.443, 0], [w - .21, .084, d - .21], .04)
  b.box('steel', 0xe6ecef, [0, -.535, 0], [w + .014, .129, d + .014], .041)
  b.box('steel', 0x6b7278, [0, -.617, 0], [w - .048, .055, d - .048], .026)
  b.box('steel', 0x293135, [0, -2.696, 0], [w - .43, 4.19, d - .43], .072)
  for (const s of sides) {
    const x = s * (w / 2 - .249)
    for (const t of sides) {
      const z = t * (depth - .249)
      b.rod('steel', 0xc7c8c8, [x, -4.8, z], [x, -.62, z], .093)
    }
    const centre = s * (w / 4 - .112)
    b.box('steel', 0x778183, [centre, -1.931, depth - .188], [w / 2 - .29, 2.48, .11], .037)
    b.box('steel', 0x5b6164, [centre, -3.81, depth - .188], [w / 2 - .29, 1.214, .11], .029)
    b.box('steel', 0x919c9e, [centre, -3.32, depth - .12], [w * .34, .122, .115], .026)
    b.box('iron', 0x141616, [centre, -3.348, depth - .102], [w * .321, .076, .085], .022)
    // Rolled steel pull and two brushed hinges on each door.
    const u = .266 * s
    b.tube('metal', 0xc5caca, [[u, -1.026, depth - .152], [u, -1.026, depth + .021],
      [u, -1.083, depth + .083], [u, -1.879, depth + .083],
      [u, -1.939, depth + .021], [u, -1.939, depth - .152]], .045, 22, 10)
    for (const y of [-1.01, -2.84]) {
      b.box('steel', 0x929897, [x - s * .064, y, depth - .122], [.136, .268, .069], .011)
      b.rod('metal', 0xb8bfbf, [x, y - .146, depth - .088], [x, y + .146, depth - .088], .03)
    }
    for (let k = 0; k < 5; k++) {
      const y = -2.359 - k * .117
      b.box('iron', 0x11191a, [centre, y, depth - .132], [w * .237, .061, .024], .012)
      b.box('steel', 0x898b8b, [centre, y + .018, depth - .116],
        [w * .241, .04, .047], .011, [-.46, 0, 0])
    }
  }
}

function board(b, w, d) {
  // Cut an actual juice channel into the rolled edge, with continuous grain
  // across its profile. Keep the dense cut marks and wet patch near the fish.
  const shape = rim([[w, d, .18, -.088],
    [w - .012, d - .012, .174, -.051], [w - .039, d - .039, .16, -.024],
    [w - .085, d - .085, .144, -.005], [w - .127, d - .127, .12, 0],
    [w - .336, d - .336, .223, 0], [w - .355, d - .355, .215, -.004],
    [w - .372, d - .372, .206, -.021], [w - .399, d - .399, .192, -.035],
    [w - .43, d - .43, .177, -.043], [w - .467, d - .467, .159, -.035],
    [w - .489, d - .489, .147, -.021], [w - .501, d - .501, .141, -.005],
    [w - .517, d - .517, .133, 0], [w - .605, d - .605, .086, 0]], 9, 't')
  b.add('butcher', white, shape)
  const edge = rim([[w - .131, d - .131, .118, -.414],
    [w - .052, d - .052, .154, -.397], [w - .009, d - .009, .176, -.365],
    [w, d, .18, -.329], [w, d, .18, -.088]], 9, 'b')
  const { position, uv } = edge.attributes
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, .5 + position.getX(i) / w + position.getZ(i) / d, .04 - .68 * position.getY(i))
  }
  b.add('plank', 0xb6794c, edge)
  prepStation(b, w, d)

  const size = Math.min(1, Math.min(w, d) / 5)
  const hero = w >= 7.5 && d >= 6.5
  if (hero) {
    ingredient(b, 'CitrusHalf', [-1.96, .002, .29], 1.02, .926)
    ingredient(b, 'CitrusSlice', [-1.53, .001, 1.03], -.188, .822)
    ingredient(b, 'Basil', [-1.8, 0, 2.16], .77, .972, 0xecdcb9)
    ingredient(b, 'Rosemary', [-.632, 0, 1.93], .345, .747, 0xb6bd94)
    ingredient(b, 'CitrusHalf', [.32, .002, -1.773], .29, .932, 0xfcedcf)
    ingredient(b, 'Basil', [-.067, 0, -1.493], 1.18, 1.04)
    ingredient(b, 'Rosemary', [1.35, 0, .604], .204, 1.43, 0xa1b4ae)
    ingredient(b, 'Rosemary', [1.514, 0, .319], -.081, 1.09, 0xb4cab5)
    for (let j = 0; j < 26; j++) {
      const a = b.random() * TAU
      const r = .45 + b.random() * .32
      const radius = .009 + .039 * b.random() ** 2
      const x = r * cos(a), z = r * 1.45 * sin(a)
      b.contact([x, .001, z], radius * 1.24, radius * 1.34, .48)
      b.oval('dew', 0xd1dcd4, [x, -.002, z], [radius, radius * .51, radius * 1.19], [0, a, 0], 8)
    }
  } else {
    const x = -w / 2 + .46 + .49 * size
    const z = -d / 2 + .36 + .73 * size
    ingredient(b, 'CitrusHalf', [x, .001, z], .59, .89 * size)
    ingredient(b, 'CitrusSlice', [x + size * .74, 0, z + .389 * size], -.27, .813 * size)
    ingredient(b, 'Basil', [-x + .26 * size, 0, d * .294], .34, 1.013 * size)
    ingredient(b, 'Rosemary', [-x + .219 * size, 0, d * .317], 1.02, .907 * size, 0xbdc7a8)
  }
  // Scattered seasoning is clustered and sized to the ingredients.
  const count = hero ? 89 : 19
  for (let i = 0; i < count; i++) {
    const angle = TAU * b.random()
    const r = (hero ? .31 : .54) + (hero ? .38 : .29) * b.random()
    const x = r * (w / 2 - .12) * cos(angle), z = r * (d / 2 - .12) * sin(angle)
    if (i % 4 === 0) {
      const r = size * (.019 + .016 * b.random())
      ingredient(b, 'Peppercorn', [x, 0, z], angle, r, i % 3 ? white : 0xffb38d)
    } else {
      const r = (.007 + .023 * b.random()) * size
      b.box('salt', i % 4 ? 0xc3b9ab : 0xe4e0d6, [x, r * .33, z], [r, r * .61, r * .81],
        0, [b.random(), angle, b.random()])
    }
  }
}

function nigiriFillet(w, d) {
  // Drape the fillet over the rice. Cut face UVs continue down the sides in
  // the direction of the muscle fibres, so the fat lines don't stretch.
  const p = [], uv = [], f = []
  const nx = 24, nz = 22
  function bend(t, half) {
    const u = Math.abs(t)
    const angle = Math.max(0, (u - .75) * TAU)
    const pos = Math.min(1, u / .75) * (half - .234) + .234 * sin(angle)
    return [Math.sign(t) * pos, .234 * (cos(angle) - 1)]
  }
  for (let j = 0; j <= nz; j++) {
    const [pz, dz] = bend(2 * j / nz - 1, d / 2)
    for (let i = 0; i <= nx; i++) {
      const [px, dx] = bend(2 * i / nx - 1, w / 2)
      const a = 2 * px / w, b = 2 * pz / d
      const x = px * (1 - .034 * b ** 4) + (sin(4.8 * b) + .28 * cos(15 * b)) * .027
      const z = pz * (1 - .024 * a ** 4) + .04 * a ** 2 * sin(9 * a + b)
      const y = Math.min(dx, dz) + .008 * sin(7 * a + 2 * b)
        - .046 * a ** 4 + .015 * a * sin(11 * b - 3 * a)
      const k = p.length / 3
      p.push(x, y, z)
      uv.push(.5 + (px - a * dx) / (w + 1.06), .5 - (pz - b * dz) / (d + 1.06))
      if (i && j) f.push(k - nx - 2, k - 1, k, k - nx - 2, k, k - nx - 1)
    }
  }
  const loop = []
  for (let j = 0; j < nx; j++) loop.push(j)
  for (let j = 0; j < nz; j++) loop.push(nx + j * (nx + 1))
  for (let j = nx; j > 0; j--) loop.push(nz * (nx + 1) + j)
  for (let j = nz; j > 0; j--) loop.push(j * (nx + 1))
  for (let row = 0; row < 4; row++) {
    const radius = [1, .993, .958, .842][row]
    const delta = [.114, .216, .294, .358][row]
    const start = p.length / 3
    for (const [i, k] of loop.entries()) {
      const ix = start + i, next = (i + 1) % loop.length
      const x = p[k * 3], z = p[k * 3 + 2]
      p.push(x * radius, p[k * 3 + 1] - delta, z * radius)
      uv.push(uv[k * 2] + delta * 1.14 * x / (w * (w + 1.06)),
        uv[k * 2 + 1] - delta * 1.14 * z / (d * (d + 1.06)))
      f.push(k, loop[next], ix, loop[next], start + next, ix)
    }
    for (let i = 0; i < loop.length; i++) loop[i] = start + i
  }
  return surface(p, uv, f)
}

function sushi(b, w, d) {
  // Salmon hangs beyond a mound of packed rice on a dark lacquer serving tray.
  b.box('enamel', 0x281617, [0, -1.35, 0], [w, .17, d], .085)
  b.box('satin', 0x976939, [0, -1.32, 0], [w + .014, .036, d + .014], .018)
  b.box('enamel', 0x120e0d, [0, -1.59, 0], [w - .48, .42, d - .48], .135)
  const rice = new RoundedBoxGeometry(w - .23, .935, d - .25, 3, .36)
  const { uv, normal } = rice.attributes
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(normal.getY(i)) < .83) uv.setY(i, uv.getY(i) * .24)
  }
  b.add('rice', 0xe9e4d9, rice, [0, -.863, 0])
  for (let i = 0; i < 61; i++) {
    const x = (b.random() - .5) * (w - .89)
    if (Math.abs(x) < .108 * w) continue
    const y = -.62 - b.random() * .492
    const z = d / 2 - .157 - (y + .812) ** 2 * .29
    b.oval('salt', i % 3 === 0 ? 0xe4e0d8 : 0xd5cec3, [x, y, z],
      [.094, .051, .058], [0, .11, b.random() * PI], 8)
  }
  b.add('salmon', white, nigiriFillet(w, d))
  const p = [], uvs = [], f = [], wrap = []
  wrap.push([-d / 2 - .015, -1.274])
  for (const sign of sides) {
    for (let j = 0; j <= 6; j++) {
      const t = (sign === -1 ? 6 - j : j) * PI / 12
      wrap.push([sign * (d / 2 - .235 + .257 * sin(t)), -.235 + .257 * cos(t)])
    }
  }
  wrap.push([d / 2 + .015, -1.274])
  for (const [j, [z, y]] of wrap.entries()) {
    const v = (z + d / 2 + (z > 0 ? -y : y)) * 1.26
    p.push(-w * .071, y, z, w * .071, y, z)
    uvs.push(0, v, 1, v)
    if (j) f.push(j * 2 - 2, j * 2, j * 2 - 1, j * 2, j * 2 + 1, j * 2 - 1)
  }
  b.add('nori', white, surface(p, uvs, f))
  for (let j = 0; j < 23; j++) {
    const sign = j % 2 ? -1 : 1
    const x = sign * w * (.19 + .17 * b.random())
    const z = d * (.26 + .096 * b.random()) * (b.random() < .5 ? -1 : 1)
    b.oval('paint', j % 4 ? 0xddbf8b : 0x312623, [x, .009, z], [.024, .014, .042], [0, j * 1.607, 0], 6)
  }
  const x = -w * .33, z = -d * .284
  ingredient(b, 'Basil', [x, .004, z], .38, .56, 0xc7e887)
  b.contact([x + .114, .002, z + .1], .29, .28, .63)
  const wasabi = new THREE.IcosahedronGeometry(1, 6)
  const points = wasabi.attributes.position
  for (let i = 0; i < points.count; i++) {
    const px = points.getX(i), py = points.getY(i), pz = points.getZ(i)
    const r = .19 + .015 * sin(px * 21 + py * 9) + .013 * sin(pz * 24) - .063 * py
    points.setXYZ(i, r * px, .162 * py + .051 * Math.max(0, py) ** 4, r * pz)
  }
  wasabi.computeVertexNormals()
  b.add('sand', 0x93bf6f, wasabi, [x + .114, .109, z + .1])
}

function pan(b, w, d) {
  const r = Math.min(w, d) * .27
  b.add('steel', 0x703025, rim([[w - .95, d - .95, r - .4, -.73],
    [w - .63, d - .63, r - .29, -.68], [w - .39, d - .39, r - .17, -.56],
    [w - .19, d - .19, r - .09, -.34], [w, d, r, .037],
    [w - .02, d - .02, r, .124], [w - .08, d - .08, r, .145]], 12, 'b'))
  b.add('metal', 0xe6dfd1, rim([[w, d, r, .1], [w, d, r, .162],
    [w - .075, d - .075, r - .037, .18], [w - .144, d - .144, r - .072, .15]], 12))
  b.add('skillet', white, rim([[w - .144, d - .144, r - .072, .15],
    [w - .25, d - .25, r - .124, .086], [w - .41, d - .41, r - .2, .005],
    [w - .55, d - .55, r - .27, 0]], 12, 't'))
  b.add('metal', 0x979797, rim([[w - 1.02, d - 1.02, r - .4, -.823],
    [w - .92, d - .92, r - .39, -.79], [w - .92, d - .92, r - .39, -.704]], 12, 'b'))
  b.rod('iron', 0x2c2524, [0, -.01, 0], [0, .009, 0], .7, .68, 32)
  b.rod('steel', 0x90492e, [0, .01, 0], [0, .015, 0], .54, .54, 32)
  for (const sign of sides) {
    b.box('metal', 0xf0dfca, [sign * (w / 2 + .02), -.19, 0], [.44, .25, .7], .094)
    b.tube('steel', 0x6e7273, [[sign * (w / 2), -.21, -.25], [sign * (w / 2 + .46), -.12, -.47],
      [sign * (w / 2 + .66), -.05, -.42], [sign * (w / 2 + .66), -.05, .42],
      [sign * (w / 2 + .46), -.12, .47], [sign * (w / 2), -.21, .25]], .101, 32, 10)
    for (const side of sides) {
      b.oval('metal', 0xdedbd2, [sign * (w / 2 - .15), .081, side * .17], [.082, .045, .061])
    }
  }
  const x = -w / 2 + .85, z = -d / 2 + .82
  for (let j = 0; j < 9; j++) {
    b.oval('juice', j % 3 ? 0xc69843 : 0xeac462,
      [x + .154 * sin(j), .002, z + .118 * cos(j)], [.289, .015, .212], [0, j, 0], 12)
  }
  b.box('juice', 0xe9cd79, [x, .093, z], [.426, .188, .326], .049, [0, .63, -.046], 2)
  for (let j = 0; j < 32; j++) {
    const r = .009 + .023 * b.random()
    b.oval('juice', 0xf2ddad, [x + (.31 + .09 * b.random()) * cos(j * .53), .011, z + .27 * sin(j * .53)], [r, r, r], null, 6)
  }
}

function planks(b, w, d, palette, gap) {
  // Leave a solid board through the centre of the landing zone.
  const n = 2 * Math.max(2, Math.floor(d / 1.16)) + 1
  const depth = d / n
  for (let i = 0; i < n; i++) {
    const z = (i + .5) * depth - d / 2
    const tone = palette[Math.floor(b.random() * palette.length)]
    b.box('plank', tone, [0, -.091, z], [w, .182, depth - gap], .033)
    for (const s of sides) {
      const x = s * (w / 2 - .19)
      b.rod('iron', 0x6e6450, [x, -.009, z], [x, .003, z], .042, .043, 8)
    }
  }
}

function crate(b, w, d) {
  const palette = [0xe6a264, 0xd08e40, 0xf6bd77, 0xe1ad65]
  planks(b, w, d, palette, .023)
  b.box('paint', 0x764227, [0, -.94, 0], [w - .25, 1.59, d - .25])
  for (const s of sides) {
    for (let i = 0; i < 4; i++) {
      const y = -.36 - .4 * i
      b.box('plank', palette[i], [0, y, s * (d / 2 - .076)], [w - .16, .37, .12], .018)
      b.box('plank', palette[3 - i], [s * (w / 2 - .076), y, 0], [.12, .37, d - .16], .018)
    }
    for (const t of sides) {
      b.box('plank', 0xfec173, [s * (w / 2 - .11), -.984, t * (d / 2 - .11)],
        [.263, 1.71, .263], .022)
    }
    // Diagonal slats and the orchard's fruit stamp.
    const run = w / 2 - .55
    b.box('plank', 0xcb8348, [s * (w / 2 + .014), -.964, 0],
      [.079, .179, Math.hypot(d - .45, 1.27)], .022, [s * Math.atan2(1.27, d - .45), 0, 0])
    b.box('plank', 0xf3b867, [s * (w * .25 + .08), -1.01, d / 2],
      [Math.hypot(run, 1.18), .202, .083], .018, [0, 0, s * Math.atan2(1.18, run)])
    b.box('paint', 0xffdb8d, [0, -.816, s * (d / 2 + .047)], [1.72, 1.13, .055], .027)
    b.box('enamel', 0x087674, [0, -.816, s * (d / 2 + .072)], [1.645, 1.052, .055], .027)
    b.oval('paint', 0xff9225, [0, -.88, s * (d / 2 + .109)], [.37, .37, .033], null, 18)
    b.oval('paint', 0xbcdc4e, [.142, -.494, s * (d / 2 + .126)], [.21, .087, .03], [0, 0, .4])
    for (const t of sides) for (let j = 0; j < 3; j++) {
      b.box('paint', 0xffda90, [t * .583, -.848 + (j - 1) * .093, s * (d / 2 + .108)],
        [j === 1 ? .263 : .162, .034, .018], .009)
    }
  }
  const x = -w / 2 + .48, z = -d / 2 + .5
  b.contact([x + .27, .004, z + .18], .72, .62, .56)
  for (let i = 0; i < 4; i++) {
    const [dx, dy, dz] = [[.04, 0, 0], [.56, 0, .055], [.26, 0, .46], [.27, .39, .21]][i]
    const center = [x + dx, .252 + dy, z + dz]
    b.oval('satin', [0xff9a0b, 0xff7d11, 0xffb627, 0xf45b0e][i], center, [.28, .263, .27], null, 14)
    leaf(b, i % 2 ? 0x448733 : 0x65a931, [center[0], center[1] + .24, center[2]], [.18, i * 2.18, .34], .37, .20)
  }
}

function awning(b, w, d) {
  const n = Math.round(w / 1.4) * 2 + 1
  const span = w / n
  const depth = d * .5
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + i * span
    const color = i % 2 ? 0xfff3d7 : 0xf24a37
    b.box('canvas', color, [x + span / 2, -.076, 0], [span + .002, .152, d], .035)
    const p = [], uv = [], f = []
    for (let k = 0; k <= 12; k++) {
      const t = k / 12
      const px = x + t * span
      const py = -.25 - .49 * span * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2))
      p.push(px, -.055, depth - .002, px, py, depth + .038 * cos(TAU * t))
      uv.push(t, 1, t, 0)
      if (k) f.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k, 2 * k - 1, 2 * k + 1)
    }
    b.add('canvas', color, surface(p, uv, f))
  }
  for (const s of sides) {
    const x = (w / 2 - .087) * s
    b.rod('metal', 0xd4a566, [x, -.151, -depth + .064], [x, -.151, depth - .071], .074)
    for (const t of sides) {
      const z = t * (depth - .16)
      b.rod('satin', 0x236461, [x, -5.96, z], [x, -.18, z], .073)
      b.rod('metal', 0xf3af44, [x, -1.24, z], [x, -.18, z - t * 1.08], .044)
    }
  }
}

function raft(b, w, d) {
  const count = 2 * Math.max(3, Math.floor(w / .88)) + 1
  const size = w / count
  const tones = [0xa39d3d, 0x999134, 0xcaac44, 0x7e942a, 0xd5b242]
  for (let i = 0; i < count; i++) {
    const x = size * (i + .5) - w / 2
    const y = -size / 2
    const edge = d / 2 - .076 * b.random()
    const tone = tones[Math.floor(b.random() * tones.length)]
    b.rod('satin', tone, [x, y, -edge], [x, y, edge], size * .494, size * .5, 12)
    b.rod('paint', 0xffde8b, [x, y, edge], [x, y, edge + .017], size * .412)
    b.rod('paint', 0x784117, [x, y, edge + .018], [x, y, edge + .022], size * .285)
    for (let j = -.5 * d + .82 + b.random() * .56; j < edge - .4; j += 1.62) {
      b.rod('paint', 0x79853d, [x, y, j - .034], [x, y, j + .034], size * .514, size * .53)
    }
    for (const s of sides) {
      const z = s * (d / 2 - .38)
      for (let j = 0; j < 2; j++) {
        const ring = new THREE.TorusGeometry(size * .535, .037, 5, 12)
        b.add('paint', j === 0 ? 0xbd763c : 0xe8a355, ring, [x, y, z + s * .077 * j], [0, .08 * s, 0])
      }
    }
  }
  for (const s of sides) {
    const z = s * (d / 2 - .38)
    b.rod('paint', 0xaf6b34, [-w / 2, -.49, z], [w / 2, -.49, z], .134)
    b.rod('paint', 0xc38646, [-w / 2, -.08, z], [w / 2, -.08, z], .092)
  }
}

function float(b, w, d) {
  const r = Math.min(w, d) * .19
  b.add('rubber', 0x16a4c7, rim([[w - .59, d - .59, r - .24, -.641],
    [w - .32, d - .32, r - .16, -.596], [w - .061, d - .061, r - .03, -.48],
    [w, d, r, -.29]], 10, 'b'))
  b.add('rubber', 0x37dee4, rim([[w, d, r, -.29], [w - .08, d - .08, r - .04, -.08],
    [w - .22, d - .22, r - .11, .03], [w - .43, d - .43, r - .214, .068],
    [w - .66, d - .66, r - .28, .04], [w - .82, d - .82, r - .33, -.145]], 10, 't'))
  b.add('rubber', white, rim([[w - .25, d - .25, r - .125, .04],
    [w - .43, d - .43, r - .214, .072]], 10))
  b.add('rubber', 0x107e9d, rim([[w, d, r, -.312], [w + .041, d + .041, r, -.297],
    [w, d, r, -.282]], 10))
  const count = 2 * Math.floor((w - .64) / 1.16) + 1
  const span = (w - .65) / count
  const palette = [0x10badc, 0x15d0dc, 0x05b7cd, 0x19d3cb]
  for (let i = 0; i < count; i++) {
    const dz = i === 0 || i === count - 1 ? .128 : 0
    b.box('rubber', palette[i % palette.length], [-w / 2 + .325 + span * (i + .5), -.186, 0],
      [span + .012, .372, d - .69 - dz], .182, null, 2)
  }
  const x = w / 2 - .52, z = -d / 2 + .53
  b.add('rubber', 0x008ead, new THREE.TorusGeometry(.202, .07, 7, 16), [x, .068, z], [PI / 2, 0, 0])
  b.rod('rubber', 0xfb4d67, [x, .015, z], [x, .407, z], .132, .185, 16)
  b.rod('rubber', 0xffeee1, [x, .407, z], [x, .455, z], .199, .189, 16)
  b.tube('rubber', 0xffbe19, [[x, .444, z], [x, .621, z], [x + .038, .696, z], [x + .17, .738, z]], .019, 7)
}

function dock(b, w, d) {
  planks(b, w, d, [0xb37c49, 0xe4b867, 0xd0986e, 0xe4aa6e, 0xcc8454], .045)
  for (const s of sides) {
    const x = (w / 2 - .24) * s
    b.box('plank', 0x885b3f, [x, -.3, 0], [.29, .34, d], .024)
    b.box('plank', 0x9c623e, [x, -1.25, 0],
      [.11, .19, Math.hypot(d - .55, 1.9)], .024, [s * Math.atan2(1.9, d - .55), 0, 0])
    for (const t of sides) {
      const z = (d / 2 - .26) * t
      b.contact([x, .003, z], .34, .34, .59)
      b.rod('plank', 0xbc774b, [x, -6, z], [x, .37, z], .212, .192, 12)
      b.rod('paint', 0xfcca88, [x, .37, z], [x, .376, z], .15, .15, 12)
      for (let j = 0; j < 3; j++) {
        b.add('paint', j % 2 ? 0xf7c782 : 0xf5ddae, new THREE.TorusGeometry(.201, .036, 5, 12),
          [x, .11 + j * .069, z], [PI / 2, 0, 0])
      }
    }
  }
  // A life ring hangs on the pier's front fascia.
  b.box('plank', 0x996443, [0, -.395, d / 2 - .185], [w - .4, .49, .24], .021)
  b.add('rubber', 0xf55228, new THREE.TorusGeometry(.442, .131, 9, 28), [0, -.56, d / 2 + .012])
  for (let i = 0; i < 4; i++) {
    b.add('rubber', 0xfff3e2, new THREE.TorusGeometry(.442, .137, 9, 5, .36),
      [0, -.56, d / 2 + .012], [0, 0, PI / 2 * i - .18])
  }
}

function sand(b, w, d) {
  // A wind-eroded sandbar: keep its centre on the collision plane, then
  // scallop the lip and jitter the strata down past the ocean's waterline.
  const p = [], uv = [], f = [], rgb = []
  const profile = [
    [-5.4, 1.09, 0xb07755], [-2.72, 1.02, 0xa66b54],
    [-2.4, 1.076, 0xbd7951], [-2.05, .955, 0xab6846],
    [-1.66, 1.012, 0xcf8a5f], [-1.1, .957, 0xd69e76],
    [-.72, .984, 0xe5b480], [-.51, 1.013, 0xffd893],
    [-.235, 1.004, 0xffe8b3], [-.104, .974, 0xfff6de],
    [-.023, .918, 0xfff6ea], [0, .835, 0xffffff],
  ]
  const n = 48
  for (const [row, [height, length, tint]] of profile.entries()) {
    const color = new THREE.Color(tint)
    for (let j = 0; j <= n; j++) {
      const a = j * TAU / n
      const edge = Math.min(1, -height / 1.5)
      const ripple = .013 * sin(11 * a) + .012 * cos(7 * a) + edge * .041 * sin(5 * a + height)
      const r = (length + ripple) / (cos(a) ** 6 + sin(a) ** 6) ** (1 / 6)
      const x = r * cos(a) * w / 2, z = r * sin(a) * d / 2
      const y = height + edge * (.11 * cos(3 * a + height) + .075 * sin(5 * a))
      const idx = row * (n + 1) + j
      p.push(x, y, z)
      rgb.push(color.r, color.g, color.b)
      uv.push(x / w + .5, .5 - z / d + y / 2.2)
      if (row && j) f.push(idx - n - 2, idx - 1, idx, idx - n - 2, idx, idx - n - 1)
    }
  }
  const center = p.length / 3
  p.push(0, 0, 0)
  uv.push(.5, .5)
  rgb.push(1, 1, 1)
  for (let j = 0; j < n; j++) f.push(center, center - j - 1, center - j - 2)
  const island = surface(p, uv, f)
  island.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  b.add('sand', white, island)
  const size = Math.min(1, Math.min(w, d) / 4.9)
  for (const s of sides) {
    const x = s * w * .344, z = -d * .362
    for (let i = 0; i < 4; i++) {
      leaf(b, [0x379364, 0x66a83f, 0x2e8263, 0x97c63d][i], [x, -.06, z],
        [.42 + b.random() * .72, -.8 + 1.1 * i, b.random() * .62], size * (.62 + .49 * b.random()), .46 * size)
    }
    for (let i = 0; i < 6; i++) {
      const r = (.13 + .21 * b.random()) * size
      b.oval('sand', i % 2 ? 0xb26c53 : 0xa39382, [x + (b.random() - .5) * .75 * size, -.04, z + b.random() * .39],
        [r, .68 * r, .97 * r], [0, i, 0], 8)
    }
  }
  b.local([-w / 2 + .9, .018, d / 2 - .95], [0, .23, 0], () => {
    b.contact([0, -.011, 0], .42, .42, .35)
    for (let i = 0; i < 5; i++) {
      const a = TAU * i / 5
      b.oval('paint', 0xf76534, [.19 * sin(a), 0, .19 * cos(a)], [.107, .066, .253], [0, a, 0])
      for (let j = 1; j < 4; j++) b.oval('paint', 0xffb574, [.087 * j * sin(a), .068, .087 * j * cos(a)], [.02, .012, .02], null, 6)
    }
  }, size)
}

function sink(b, w, d) {
  const r = Math.min(w, d) * .19
  b.add('steel', 0x97a4a6, rim([[w - .95, d - .95, r - .4, -.99],
    [w - .68, d - .68, r - .31, -.93], [w - .27, d - .27, r - .12, -.76],
    [w - .13, d - .13, r, -.53]], 8, 'b'))
  b.add('enamel', 0xfffbe5, rim([[w - .13, d - .13, r, -.53],
    [w, d, r, -.142], [w, d, r, .048], [w - .047, d - .047, r, .128],
    [w - .136, d - .136, r - .057, .16], [w - .448, d - .448, r - .15, .16],
    [w - .533, d - .533, r - .19, .12], [w - .615, d - .615, r - .23, -.032]], 8, 't'))
  b.add('metal', 0xaebcb9, rim([[w, d, r, .042], [w + .011, d + .011, r, .085],
    [w - .029, d - .029, r, .122]]))
  b.rod('metal', 0x8e9c81, [0, -2.17, 0], [0, -.985, 0], .112, .149)
  b.tube('metal', 0xc3b39b, [[0, -2.1, 0], [0, -2.4, 0],
    [0, -2.58, -.24], [0, -2.42, -.55], [0, -2.22, -.57], [0, -2.16, -d / 2 + .42]], .113, 18)
  b.rod('metal', 0x8e9c81, [0, -6, -d / 2 + .42], [0, -2.066, -d / 2 + .42], .127)
  // Offset the tap so Finn's landing line and the camera are unobstructed.
  const x = -w / 2 + .21, z = -d * .18
  b.rod('steel', 0xe4e1d9, [x, .13, z], [x, .256, z], .169, .123, 16)
  b.tube('metal', 0xe4e3df, [[x, .204, z], [x, .935, z], [x + .085, 1.114, z],
    [x + .29, 1.181, z], [x + .49, 1.114, z], [x + .56, .967, z]], .069, 21, 10)
  b.rod('metal', 0xc9e3da, [x + .56, .887, z], [x + .56, .995, z], .087, .095)
  for (const s of sides) {
    const zz = z + s * .451
    b.rod('steel', 0xd3d1ca, [x, .14, zz], [x, .346, zz], .107, .061)
    b.box('metal', 0xdad9d6, [x, .34, zz], [.294, .085, .085], .036)
    b.box('metal', 0xdad9d6, [x, .34, zz], [.085, .085, .294], .036)
    b.rod('enamel', s > 0 ? 0xd73d3d : 0x007ecf, [x, .36, zz], [x, .409, zz], .054)
  }
  for (const s of sides) for (const t of sides) {
    const x = s * (w / 2 - .62), z = t * (d / 2 - .62)
    b.rod('steel', 0x989d9e, [x, -5.85, z], [x, -.97, z], .073, .138)
  }
}

function launchMark(b, w, d) {
  const size = Math.min(1.16, Math.min(w, d) * .22)
  const mark = new THREE.Shape()
  mark.moveTo(-.52, -.08)
  mark.lineTo(0, .21)
  mark.lineTo(.52, -.08)
  mark.lineTo(.52, -.26)
  mark.lineTo(0, .014)
  mark.lineTo(-.52, -.26)
  mark.closePath()
  for (const offset of [-.19, .19]) {
    for (const under of [true, false]) {
      const shape = new THREE.ExtrudeGeometry(mark, {
        depth: .012, bevelSize: .015, bevelThickness: .005, bevelSegments: 1,
      })
      const scale = size * (under ? 1.11 : 1)
      shape.rotateX(-PI / 2).scale(scale, 1, scale)
      b.add('paint', under ? 0x863b1b : 0xfff9bf, shape,
        [0, under ? .024 : .05, offset * size + (under ? .035 : 0)])
    }
  }
}

const builders = { board, sushi, pan, crate, awning, raft, float, dock, sand, sink }

export function platform(kind, w, d) {
  const b = new Builder(w, d)
  builders[kind](b, w, d)
  if (kind === 'pan' || kind === 'awning' || kind === 'float') launchMark(b, w, d)
  return b.result(kind)
}
