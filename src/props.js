import {resource} from './resource.js'
import {loadAsset} from './assets.js'
// Playable set pieces. All dimensions are in metres, with local y=0 at the
// landing plane. Combine each material's details in one indexed mesh so that
// garnishes and hardware don't each add a draw call.
import * as THREE from 'three'
import { sceneryFinish } from './world.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const PI = Math.PI
const TAU = PI * 2
const { cos, sin } = Math
const sides = [-1, 1]
const white = 0xffffff
const materials = new Map()
const models = new Map()
const images = new Map()
let ready

// Stage creation awaits the PBR maps so even the first title frame has the
// actual wet wood and citrus, including on a cold GitHub Pages visit.
export async function preloadProps() {
  if (typeof document === 'undefined') return
  if (!ready) ready = loadProps()
  return ready
}

async function loadProps() {
  const loader = new GLTFLoader()
  const imageLoader = new THREE.TextureLoader()
  async function model(name) {
    const { scene } = await loadAsset(loader, './models/props/' + name + '.glb')
    scene.traverse(mesh => {
      if (!mesh.isMesh) return
      // GLTFLoader uses top-left UVs. The atlas shared with the procedurally
      // placed models follows Three's bottom-left convention.
      const uv = mesh.geometry.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
      models.set(mesh.name, mesh.geometry)
    })
  }
  const jobs = [model('garnish'), model('coast')]
  for (const { texture, shared, colorOnly } of Object.values(finishes)) {
    if (!texture || shared) continue
    for (const suffix of colorOnly ? [''] : ['', '-n', '-r']) {
      const key = texture + suffix
      const url = './models/props/' + key + '.webp'
      jobs.push(loadAsset(imageLoader, url).then(image => images.set(key, image)))
    }
  }
  await Promise.all(jobs)
}

const finishes = {
  paint: { roughness: .55 },
  leaf: { roughness: .55, side: THREE.DoubleSide },
  satin: { roughness: .32, metalness: .16 },
  enamel: { roughness: .22, metalness: .08, clearcoat: .46, clearcoatRoughness: .21 },
  juice: { roughness: .26, clearcoat: .28, clearcoatRoughness: .16 },
  metal: { roughness: .24, metalness: .82 },
  iron: { roughness: .54, metalness: .52 },
  butcher: { texture: 'butcher', relief: 1.09, clearcoat: .15, clearcoatRoughness: .56 },
  garnish: { texture: 'garnish', relief: .89, side: THREE.DoubleSide },
  steel: { texture: 'steel', relief: 1.02, metalness: .81 },
  skillet: { texture: 'skillet', relief: .57, metalness: .26 },
  salt: { roughness: .28, metalness: .09 },
  dew: { roughness: .093, metalness: .16, transparent: true, opacity: .37, depthWrite: false,
    clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.6 },
  nori: { texture: 'nori', relief: .89 },
  timber: { texture: 'timber', relief: .84 },
  linen: { texture: 'linen', shared: true, relief: .76, side: THREE.DoubleSide },
  dune: { texture: 'dune', shared: true, relief: .85 },
  basalt: { texture: 'basalt', shared: true, relief: .92, metalness: .03 },
  rope: { texture: 'rope', shared: true, relief: 1.02 },
  shell: { texture: 'shell', relief: .88, side: THREE.DoubleSide },
  vinyl: { texture: 'vinyl', relief: .77, clearcoat: .08, clearcoatRoughness: .32 },
  bamboo: { texture: 'bamboo', relief: .84 },
  label: { texture: 'label', colorOnly: true, roughness: .87 },
  plank: { texture: 'plank', relief: 1.1 },
  sand: { texture: 'sand', relief: 1.2 },
  rice: { texture: 'rice', relief: .95 },
  salmon: { texture: 'salmon', relief: .74, clearcoat: .22, clearcoatRoughness: .28 },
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
  const { texture, relief, shared, colorOnly, ...options } = finishes[name]
  if (texture && typeof document !== 'undefined') {
    const source = shared && sceneryFinish(texture)
    const load = suffix => {
      const key = texture + suffix
      const folder = shared && texture !== 'rope' ? 'world' : 'props'
      const map = images.get(key) ?? new THREE.TextureLoader().load(resource('./models/' + folder + '/' + key + '.webp'))
      map.wrapS = map.wrapT = THREE.RepeatWrapping
      map.anisotropy = 6
      return map
    }
    options.map = source?.map ?? load('')
    options.map.colorSpace = THREE.SRGBColorSpace
    if (!colorOnly) {
      options.normalMap = source?.normalMap ?? load('-n')
      options.normalScale = new THREE.Vector2(relief, relief)
      options.roughnessMap = source?.roughnessMap ?? load('-r')
    }
    if (texture === 'butcher') options.clearcoatRoughnessMap = options.roughnessMap
  }
  const Finish = options.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial
  const mat = new Finish({ name: 'FLOP/' + name, vertexColors: true, ...options })
  if (name === 'basalt') mat.onBeforeCompile = wetBasalt
  materials.set(name, mat)
  return mat
}

function vector([x, y, z]) {
  return new THREE.Vector3(x, y, z)
}

class Builder {
  constructor(w, d, kind) {
    this.parts = new Map()
    this.frame = new THREE.Matrix4()
    this.seed = Math.floor(w * 947 + d * 2611 + kind.charCodeAt(0) * 891)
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

// Plate garnish shares one atlas, including the herb veins, lemon juice
// vesicles, seeds and peppercorns. The compact GLB is editable in Blender.
function ingredient(b, name, pos, angle, size, tint = white) {
  const geo = models.get(name)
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
    ingredient(b, 'CitrusSlice', [-1.72, .001, 1.27], -.188, .822)
    ingredient(b, 'Basil', [-1.8, 0, 2.16], .77, .972, 0xecdcb9)
    ingredient(b, 'Rosemary', [-.632, 0, 1.93], .345, .747, 0xb6bd94)
    ingredient(b, 'CitrusHalf', [1.68, .002, -1.773], .29, .932, 0xfcedcf)
    ingredient(b, 'Basil', [1.26, 0, -1.493], 1.18, 1.04)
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

// Texture scale stays consistent between a full deck, the slats of a crate
// and a narrow diagonal brace. Local X is always along the timber's grain.
function timber(b, tone, pos, [length, height, depth], rotate, worn = false) {
  const g = new RoundedBoxGeometry(length, height, depth, 1, Math.min(.032, height * .13, depth * .07))
  const { position, uv } = g.attributes
  const start = .15 + .7 * b.random()
  const dir = b.random() < .5 ? -1 : 1
  const phase = TAU * b.random()
  const repeat = Math.min(.986, length / 6.42)
  const stain = new THREE.Color(tone)
  const rgb = []
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    const gx = x / length
    const gy = y / height
    uv.setXY(i, .5 + dir * gx * repeat, start + .224 * (y - z))
    const chipped = worn ? .019 * sin(14 * z + phase) * gx : 0
    position.setX(i, x + chipped)
    const sides = 1 - Math.min(1, Math.abs(z) / depth * 2) ** 16
    const end = 1 - Math.min(1, Math.abs(gx) * 2) ** 28
    const shade = (.71 + .13 * sides + .16 * end) * (.84 + .16 * (gy + .5))
    rgb.push(stain.r * shade, stain.g * shade, stain.b * shade)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  b.add('timber', white, g, pos, rotate)
}

function hawser(b, points, radius, color = white, segments = 12) {
  const curve = new THREE.CatmullRomCurve3(points.map(vector))
  const shape = new THREE.TubeGeometry(curve, segments, radius, 7)
  const uv = shape.attributes.uv
  const turns = curve.getLength() / (8 * PI * radius)
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * turns)
  b.add('rope', color, shape)
}

function wrapRope(b, pos, radius, width, angle = 0, tint = white) {
  const g = new THREE.TorusGeometry(radius, width, 6, 16)
  const uv = g.attributes.uv
  const repeat = Math.max(1, Math.round(radius / (4 * width)))
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * repeat)
  b.add('rope', tint, g, pos, [angle, 0, 0])
}

function planks(b, w, d, palette, gap) {
  const n = 2 * Math.max(2, Math.floor(d / 1.037)) + 1
  const depth = d / n
  for (let i = 0; i < n; i++) {
    const z = (i + .5) * depth - d / 2
    const tone = palette[Math.floor(b.random() * palette.length)]
    const y = -.088 - .007 * b.random()
    timber(b, tone, [.028 * (b.random() - .5), y, z],
      [w - .036 * b.random(), .181, depth - gap - .011 * b.random()], null, true)
    for (const s of sides) {
      const x = s * (w / 2 - .212 - .013 * b.random())
      for (const t of sides) {
        const pz = z + t * depth * .262
        b.contact([x, y + .095, pz], .083, .071, .65)
        b.rod('steel', 0x6d6155, [x, y + .088, pz], [x, y + .098, pz], .036, .028, 7)
      }
    }
  }
}

// A brass-banded pile, with darker timber and algae at the high-water mark.
function pierPost(b, x, z, top, radius) {
  const shape = new THREE.CylinderGeometry(radius, radius * 1.117, top + 6, 14, 9)
  const { uv, position } = shape.attributes
  const rgb = []
  const offset = b.random() * .49
  for (let j = 0; j < uv.count; j++) {
    const y = position.getY(j) + (top - 6) / 2
    const t = uv.getX(j)
    const line = y + .079 * sin(t * TAU * 9) + .037 * cos(t * TAU * 21)
    const c = new THREE.Color(line < -2.37 ? 0x656d51 : line < -1.5 ? 0x9a8c79 : 0xb4a998)
    if (y >= top - .005) c.setHex(0xd2bea0)
    c.toArray(rgb, j * 3)
    uv.setXY(j, (y + 6) / 7.1, offset + t * .31)
  }
  shape.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  b.add('timber', white, shape, [x, (top - 6) / 2, z])
  for (const y of [top - .095, -.36]) {
    b.rod('steel', 0x645444, [x, y - .036, z], [x, y + .036, z], radius * 1.041, radius * 1.041, 14)
  }
}

function fruit(b, x, y, z, radius, color, yaw, tilt, leaf) {
  const orange = models.get('Clementine')
  const stem = models.get('CitrusCrown')
  if (!orange || !stem) return
  b.local([x, y, z], [0, yaw, tilt], () => {
    b.add('garnish', color, orange.clone())
    if (leaf) b.add('garnish', 0xd9e2d2, stem.clone())
  }, radius)
  if (y < radius * 1.08) b.contact([x, .004, z], radius * 1.18, radius * 1.27, .91)
}

function crate(b, w, d) {
  const palette = [0xfbcfa3, 0xf4d3a7, 0xffddbb, 0xffe5c2]
  planks(b, w, d, palette, .018)
  b.box('paint', 0x3d2919, [0, -.94, 0], [w - .258, 1.59, d - .258])
  for (const s of sides) {
    for (let i = 0; i < 4; i++) {
      const y = -.36 - .4 * i
      timber(b, palette[i], [0, y, s * (d / 2 - .076)], [w - .16, .367, .116])
      timber(b, palette[3 - i], [s * (w / 2 - .076), y, 0],
        [d - .16, .367, .116], [0, PI / 2, 0])
    }
    for (const t of sides) {
      const x = s * (w / 2 - .16), z = t * (d / 2 - .16)
      timber(b, 0xecc69d, [x, -.984, z], [1.71, .349, .353], [0, 0, PI / 2])
      b.box('steel', 0x7f725f, [x, -.269, z], [.381, .149, .382], .022)
      b.box('steel', 0x837665, [x, -1.56, z], [.381, .13, .382], .012)
      pierPost(b, x, z, -1.466, .163)
    }
    const run = w / 2 - .55
    timber(b, 0xc5a17c, [s * (w / 2 + .014), -.964, 0],
      [Math.hypot(d - .45, 1.27), .199, .084], [0, PI / 2, s * Math.atan2(1.27, d - .45)])
    timber(b, 0xffe3bb, [s * (w * .25 + .083), -1.01, d / 2],
      [Math.hypot(run, 1.18), .214, .083], [0, 0, s * Math.atan2(1.18, run)])
    // Jute lifting handles loop through the ends of each crate.
    const x = s * (w / 2 + .028)
    hawser(b, [[x, -.41, -.47], [x + .094 * s, -.451, -.37], [x + .16 * s, -.559, 0],
      [x + .094 * s, -.451, .37], [x, -.41, .47]], .047, 0xe5d3af)
  }
  b.add('label', white, new THREE.PlaneGeometry(1.64, .967), [0, -.883, d / 2 + .049], [0, 0, -.023])
  for (const s of sides) for (const t of sides) {
    b.rod('steel', 0x998267, [s * .736, -.88 + t * .39, d / 2],
      [s * .736, -.88 + t * .39, d / 2 + .06], .031, .025, 7)
  }
  const x = -w / 2 + .493, z = -d / 2 + .431
  fruit(b, x, .268, z, .296, 0xfcb272, -.83, .47, true)
  fruit(b, x + .559, .247, z + .084, .273, 0xef8f67, .17, -.35, false)
  fruit(b, x + .199, .24, z + .516, .264, 0xf98955, 1.27, -.62, true)
  fruit(b, x + .224, .672, z + .176, .267, 0xffaf52, .51, -.08, true)
  fruit(b, x + .943, .181, z + .549, .201, 0xf9975a, 1.47, .36, false)
  ingredient(b, 'CitrusSlice', [x + .701, 0, z + .945], -.43, .417, 0xffb377)
  ingredient(b, 'Basil', [x - .144, .004, z + 1.282], -.48, .54, 0xb2c5a2)
}

function dock(b, w, d) {
  const colors = [0xcec4b6, 0xf6ebd9, 0xe7ded4, 0xe7d5be, 0xe5d7bf]
  planks(b, w, d, colors, .031)
  const r = .149
  for (const s of sides) {
    const x = (w / 2 - .135) * s
    const dz = d / 2 - .215
    timber(b, 0x9d856c, [x, -.326, 0], [d + .016, .32, .308], [0, PI / 2, 0])
    timber(b, 0xc5aa90, [x, -1.398, 0], [Math.hypot(d - .44, 2.17), .202, .148],
      [0, PI / 2, s * Math.atan2(2.17, d - .44)])
    for (const t of sides) {
      const z = dz * t
      b.contact([x, .003, z], .33, .33, .69)
      pierPost(b, x, z, .748, r)
      for (let j = 0; j < 3; j++) {
        wrapRope(b, [x, .41 + j * .074, z], .179, .039, PI / 2 + j * .016,
          j === 0 ? 0xccc4ab : 0xf5ebd6)
      }
    }
    // Marine rope sags between posts; leave both launch directions open.
    hawser(b, [[x, .482, -dz], [x + s * .035, .28, -dz * .48], [x + s * .059, .211, 0],
      [x + s * .035, .28, dz * .48], [x, .482, dz]], .052, 0xf6e5c6, 19)
    timber(b, 0xae9072, [0, -.389, s * (d / 2 - .124)], [w - .223, .467, .231])
  }
  const z = d / 2 + .05
  b.add('vinyl', 0xe34821, new THREE.TorusGeometry(.442, .131, 10, 32), [0, -.602, z])
  for (let i = 0; i < 4; i++) {
    const a = i * PI / 2
    b.add('vinyl', 0xe6e4d7, new THREE.TorusGeometry(.442, .137, 10, 5, .35),
      [0, -.602, z], [0, 0, a - .175])
    const path = []
    for (let j = 0; j <= 6; j++) {
      const angle = a + j / 6 * PI / 2
      const r = .54 + .122 * sin(j / 6 * PI)
      path.push([r * cos(angle), -.602 + r * sin(angle), z + .037])
    }
    hawser(b, path, .022, 0xffeace, 8)
  }
}

function awning(b, w, d) {
  const n = Math.round(w / 1.36) * 2 + 1
  const span = w / n, depth = d / 2
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + i * span
    const color = i % 2 ? 0xfff1d7 : 0xb33222
    const p = [], uv = [], f = [], border = []
    // The top stretches between the supports, then folds over the front
    // rail and drops into a slightly rippled scalloped valance.
    const cols = 12
    for (let j = 0; j <= 18; j++) {
      for (let k = 0; k <= cols; k++) {
        const t = k / cols, v = Math.min(j / 12, 1)
        const curtain = Math.max(0, j - 12) / 6
        const px = x + t * span
        const trough = Math.sin(PI * v) ** 2
        const edgeWeight = Math.min(1, (w * .5 - Math.abs(px)) * 2)
        const sag = (.029 + .009 * cos(TAU * t) + .007 * sin(px * 11 + 4 * v)) * trough * edgeWeight
        const hem = .206 + .42 * span * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2))
        const fold = .073 * sin(6.12 * px + i * .008) + .018 * cos(17 * px)
        const py = -.003 - sag - curtain * hem + curtain * .021 * sin(9 * px)
        const z = -depth + d * v + (.072 * sin(PI * curtain ** .56) + curtain * fold)
        const idx = p.length / 3
        p.push(px, py, z)
        uv.push(px * .64, (z - py) * .64)
        if (j && k) f.push(idx - cols - 2, idx - 1, idx, idx - cols - 2, idx, idx - cols - 1)
        if (j === 18) border.push([px, py, z])
      }
    }
    b.add('linen', color, surface(p, uv, f))
    b.tube('linen', i % 2 ? 0xe1c39d : 0x8d261e, border, .014, 14, 4)
    if (i) {
      b.tube('linen', 0xe1c6a2, [[x, -.002, -depth], [x, -.021, -.55 * depth], [x, -.039, 0],
        [x, -.021, .55 * depth], [x, -.003, depth]], .0069, 11, 4)
    }
  }
  for (const s of sides) {
    const x = (w / 2 - .087) * s
    b.rod('steel', 0x776957, [x, -.132, -depth + .062], [x, -.132, depth - .097], .065)
    b.rod('steel', 0x938775, [-w / 2, -.113, s * (depth - .125)], [w / 2, -.113, s * (depth - .125)], .097)
    for (const t of sides) {
      const z = t * (depth - .16)
      b.rod('steel', 0x434a45, [x, -6.12, z], [x, -.116, z], .087, .076)
      b.rod('steel', 0x796043, [x, -1.24, z], [x, -.12, z - t * 1.08], .037)
      b.rod('steel', 0x796043, [x, -1.24, z], [x - s * 1.05, -.12, z], .037)
      b.rod('steel', 0x8e7e63, [x, -1.295, z], [x, -1.107, z], .102)
      for (let j = 0; j < 3; j++) wrapRope(b, [x, -.441 - j * .051, z], .105, .026, PI / 2)
      b.add('steel', 0x76634a, new THREE.TorusGeometry(.044, .009, 5, 12),
        [x, .006, z], [PI / 2, 0, 0])
    }
  }
}

function bambooPole(b, x, d, radius, tint) {
  // Each node is part of the stem. The hollow cut ends roll inward and shade
  // down to near-black, retaining a crisp, fibrous rim in a low camera shot.
  const edge = d / 2 - b.random() * .113
  const n = 12
  const p = [], uv = [], f = [], rgb = []
  const seed = b.random()
  const color = new THREE.Color(tint)
  const rows = [[-edge, .981, .59], [-edge + .063, 1, .91]]
  for (let z = -edge + .73 + b.random() * .91; z < edge - .51; z += 1.39 + b.random() * .29) {
    rows.push([z - .077, .995, .92], [z - .039, 1.057, .53], [z - .009, 1.082, .92],
      [z + .02, 1.062, 1.07], [z + .066, .984, .92])
  }
  rows.push([edge - .109, .991, 1], [edge - .009, 1, .79], [edge, .965, 1.23],
    [edge - .014, .668, 1.1], [edge - .031, .637, .434],
    [edge - .17, .636, .06], [edge - .27, .627, .019], [edge - .28, .003, .014])
  for (const [j, [z, scale, factor]] of rows.entries()) {
    for (let k = 0; k <= n; k++) {
      const v = k / n, angle = v * TAU
      const idx = p.length / 3
      const r = scale * radius * (1 + .019 * cos(3 * angle + seed) + .007 * sin(z * 3.5 + seed * 9))
      const chips = j >= rows.length - 7 ? .013 * sin(7 * angle - seed * 13) : 0
      p.push(x + r * cos(angle), -.99 * radius + r * sin(angle), z + chips)
      uv.push(seed + .49 + z / 4.89, v + seed)
      const kColor = factor * (.74 + .26 * sin(angle))
      rgb.push(color.r * kColor, color.g * kColor, color.b * kColor)
      if (j && k) f.push(idx - n - 2, idx - n - 1, idx, idx - n - 2, idx, idx - 1)
    }
  }
  const g = surface(p, uv, f)
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  b.add('bamboo', white, g)
}

function raft(b, w, d) {
  const count = 2 * Math.max(3, Math.floor(w / .885)) + 1
  const size = w / count
  const tones = [0xddcf98, 0xc2a883, 0xb1ad7c, 0xc8b98b, 0xefe4cc, 0xb2c36a]
  for (let i = 0; i < count; i++) {
    const x = size * (i + .5) - w / 2
    const r = size * (.478 + b.random() * .016)
    bambooPole(b, x, d, r, tones[Math.floor(b.random() * tones.length)])
    for (const s of sides) {
      const z = s * (d / 2 - .386)
      wrapRope(b, [x, -r, z], r + .019, .03, .081 * s, 0xb9865e)
      wrapRope(b, [x, -r, z + s * .067], r + .019, .03, .084 * s, 0xe3c292)
    }
  }
  for (const s of sides) {
    const z = s * (d / 2 - .386)
    timber(b, 0xc59866, [0, -size - .065, z], [w + .06, .176, .246])
    hawser(b, [[-w / 2, -.17, z], [-w * .42, .061, z], [0, .056, z + .011],
      [w * .43, .061, z], [w / 2, -.17, z]], .037, 0xc4a17c, 29)
    for (const t of sides) {
      const x = t * (w / 2 - size * .5)
      hawser(b, [[x, .049, z], [x + .233 * t, -.066, z], [x + .214 * t, -.384, z],
        [x + .105 * t, -.551, z], [x, -.591, z], [x - .214 * t, -.38, z]], .044, 0xc8a578)
    }
  }
}

function float(b, w, d) {
  const r = Math.min(w, d) * .19
  b.add('vinyl', 0x095878, rim([[w - .59, d - .59, r - .24, -.641],
    [w - .32, d - .32, r - .16, -.596], [w - .061, d - .061, r - .03, -.48],
    [w, d, r, -.29]], 10, 'b'))
  b.add('vinyl', 0x218693, rim([[w, d, r, -.29], [w - .08, d - .08, r - .04, -.08],
    [w - .22, d - .22, r - .11, .03], [w - .43, d - .43, r - .214, .068],
    [w - .66, d - .66, r - .28, .04], [w - .82, d - .82, r - .33, -.145]], 10, 't'))
  b.add('vinyl', 0xe5e0ce, rim([[w - .25, d - .25, r - .125, .04],
    [w - .43, d - .43, r - .214, .072]], 10))
  b.add('vinyl', 0x164251, rim([[w, d, r, -.312], [w + .041, d + .041, r, -.297],
    [w, d, r, -.282]], 10))
  const count = 2 * Math.floor((w - .64) / 1.07) + 1
  const span = (w - .65) / count
  const palette = [0x12778a, 0x198493, 0x207184, 0x0f788b]
  for (let i = 0; i < count; i++) {
    const dz = i === 0 || i === count - 1 ? .128 : 0
    const x = -w / 2 + .325 + span * (i + .5)
    b.box('vinyl', palette[i % palette.length], [x, -.186, 0],
      [span + .012, .372, d - .69 - dz], .182, null, 2)
  }
  // Reinforced grab handles and inflation valve.
  for (const s of sides) {
    const x = s * (w / 2 - .207)
    for (const t of sides) {
      b.oval('vinyl', 0x1c4652, [x, .058, .398 * t], [.171, .037, .148])
      b.rod('vinyl', 0x2b2f30, [x, .061, .398 * t], [x, .146, .398 * t], .087, .054)
    }
    b.tube('vinyl', 0x252829, [[x, .121, -.398], [x, .201, -.373],
      [x, .228, -.272], [x, .228, .272], [x, .201, .373], [x, .121, .398]], .056, 14, 8)
  }
  const vx = -w / 2 + .449, vz = d / 2 - .493
  b.rod('vinyl', 0x22444a, [vx, .017, vz], [vx, .079, vz], .117, .105, 14)
  b.rod('vinyl', 0x171e23, [vx, .079, vz], [vx, .119, vz], .081, .081, 12)
  const x = w / 2 - .52, z = -d / 2 + .53
  b.add('vinyl', 0x153e48, new THREE.TorusGeometry(.202, .07, 8, 20), [x, .068, z], [PI / 2, 0, 0])
  b.rod('vinyl', 0xa52e29, [x, .015, z], [x, .407, z], .132, .185, 24)
  for (let j = 0; j < 3; j++) b.rod('vinyl', 0xe8dcca,
    [x, .258 + .037 * j, z], [x, .274 + .037 * j, z], .169 + .005 * j, .172 + .005 * j, 24)
  b.rod('vinyl', 0xf7f3eb, [x, .407, z], [x, .451, z], .199, .189, 24)
  b.rod('vinyl', 0xd9d9cd, [x, .451, z], [x, .466, z], .168, .163, 24)
  b.tube('vinyl', 0xd5ae61, [[x, .444, z], [x, .621, z], [x + .038, .696, z], [x + .17, .738, z]], .019, 7)
}

// Foam, algae and mineral staining sit at a fixed elevation even if a pad's
// landing height changes. Share the basalt maps with the distant headlands.
function wetBasalt(shader) {
  shader.vertexShader = 'varying float shoreY;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\nshoreY=(modelMatrix*vec4(position,1.)).y;')
  shader.fragmentShader = 'varying float shoreY;\n' + shader.fragmentShader.replace(
    '#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      float tide=shoreY+3.48+(diffuseColor.g-.19)*.51;
      float wet=1.-smoothstep(.05,.51,tide);
      float algae=smoothstep(.20,.66,tide)*(1.-smoothstep(.59,1.14,tide));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.49,.58,.63),wet);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.59,.78,.54),algae);
      roughnessFactor=mix(roughnessFactor,.19,wet*.83);
    `)
}

function beachGrass(b, x, y, z, scale) {
  const points = [], uvs = [], faces = [], colors = []
  for (let i = 0; i < 37; i++) {
    const angle = b.random() * TAU
    const radius = .25 * Math.sqrt(b.random())
    const height = (.42 + .497 * b.random()) * (1 - radius * 1.9)
    const spread = .095 + .35 * b.random()
    const tone = new THREE.Color([0x827744, 0x7c8437, 0x637033, 0x939544, 0xaca357][i % 5])
    const tip = new THREE.Color(0xd9bd7c)
    const halfWidth = .014 + .019 * b.random()
    for (let j = 0; j <= 4; j++) {
      const t = j / 4
      const r = radius + spread * t ** 1.72
      const px = r * cos(angle) - .168 * t * t
      const pz = r * sin(angle) + .049 * t
      const py = height * t - r * t ** 3 * radius
      const hue = tone.clone().lerp(tip, .51 * t ** 3).multiplyScalar(.47 + .61 * t)
      const k = points.length / 3
      for (const s of sides) {
        const off = s * halfWidth * (1.001 - t ** 2)
        points.push((px + off * sin(angle + .42 * t)) * scale, py * scale, (pz - off * cos(angle + .42 * t)) * scale)
        uvs.push(s === 1 ? 1 : 0, t)
        colors.push(hue.r, hue.g, hue.b)
      }
      if (j) faces.push(k - 2, k - 1, k, k, k - 1, k + 1)
    }
  }
  const clump = surface(points, uvs, faces)
  clump.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  b.add('leaf', white, clump, [x, y, z])
}

function starfish(b, pos, size) {
  // A textured five-armed sea star, half buried in the sand.
  const p = [], uv = [], f = []
  const n = 75
  for (let k = 0; k < 5; k++) {
    for (let j = 0; j <= n; j++) {
      const a = j / n * TAU
      const knuckle = (.5 + .5 * cos(a * 5)) ** 4
      const radius = (.31 + .69 * knuckle) * (1 + .14 * sin(3 * a)) * (1 - .207 * k)
      const wave = a + .139 * radius * sin(a * 3)
      const x = radius * cos(wave), z = radius * sin(wave)
      const y = .247 * (1 - .73 * radius) * Math.sin(k * PI * .135)
      p.push(x * size, y * size, z * size)
      uv.push(.5 + .53 * x, .5 + .53 * z)
      const i = k * (n + 1) + j
      if (k && j) f.push(i - n - 2, i - 1, i, i - n - 2, i, i - n - 1)
    }
  }
  const center = p.length / 3
  p.push(0, .244 * size, 0)
  uv.push(.5, .5)
  for (let i = 0; i < n; i++) f.push(center, center - i - 1, center - i - 2)
  b.add('sand', 0xd65f38, surface(p, uv, f), pos)
}

function sand(b, w, d) {
  const final = w >= 6.75
  const phase = 1.89 * b.random()
  const size = Math.min(1, Math.min(w, d) / 4.8)
  const bank = (a, radius) => {
    // Eroded outline. Keep the eastern lip clear for the last dive.
    const round = (Math.abs(cos(a)) ** 3.8 + Math.abs(sin(a)) ** 3.8) ** (-1 / 3.8)
    const scallop = .058 * sin(5 * a + phase) + .032 * cos(7 * a) + .02 * sin(13 * a - phase)
    const r = round * radius * (1 + scallop)
    const x = r * cos(a) * w * .5
    const z = r * sin(a) * d * .5
    const east = final ? Math.exp(-z * z * .398) * .14 : 0
    return [x > 0 ? x * (1 - east) : x, z]
  }
  function terrain(rows, stone) {
    const p = [], uv = [], f = [], rgb = []
    const n = 64
    for (const [row, [height, radius, tint]] of rows.entries()) {
      const color = new THREE.Color(tint)
      for (let j = 0; j <= n; j++) {
        const a = j * TAU / n
        const edge = Math.min(.4, -height * .33)
        const drift = (.5 + .5 * sin(3 * a + .68 * cos(5 * a) + phase)) ** 2
        const tail = stone ? 0 : drift * Math.min(.93, -height)
        const [x, z] = bank(a, radius + .11 * tail + edge * .17 * sin(4 * a + height))
        const y = height - .47 * tail + edge * (.32 * cos(3 * a - height) + .22 * sin(5 * a)) +
          .012 * cos(x * 4.2 - z) * sin(z * 5.1 + x)
        const idx = row * (n + 1) + j
        p.push(x, y, z)
        rgb.push(color.r, color.g, color.b)
        if (stone) uv.push(j / n * 7, y * .41)
        else uv.push(.43 + x * .419, .56 - z * .419 + y * .127)
        if (row && j) f.push(idx - n - 2, idx - 1, idx, idx - n - 2, idx, idx - n - 1)
      }
    }
    const center = p.length / 3
    p.push(0, rows.at(-1)[0], 0)
    uv.push(.43, .56)
    rgb.push(1, 1, 1)
    for (let i = 0; i < n; i++) f.push(center, center - i - 1, center - i - 2)
    const shape = surface(p, uv, f)
    shape.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    b.add(stone ? 'basalt' : 'dune', white, shape)
  }

  terrain([[-5.54, 1.1, 0x424343], [-3.73, 1.08, 0x5c6664],
    [-2.91, 1.053, 0x716960], [-1.54, 1.013, 0x696460],
    [-.84, 1.032, 0xb8a295], [-.362, 1.013, 0x998871],
    [-.227, .976, 0xcebc9b], [-.132, .894, 0xc9b797]], true)
  terrain([[-.419, .843, 0x9b7f62], [-.266, .938, 0xcfa87d],
    [-.123, .962, 0xe5cca3], [-.041, .902, 0xffeac7], [-.007, .818, 0xfff4e3],
    [0, .69, white], [0, .49, 0xfff9ee], [0, .276, white]], false)

  function rock(type, pos, scale, rotation, tint) {
    const geom = models.get(type)?.clone() ?? new THREE.IcosahedronGeometry(1, 1)
    const { position, normal } = geom.attributes
    const outward = new THREE.Vector3()
    const n = new THREE.Vector3()
    for (let i = 0; i < position.count; i++) {
      outward.fromBufferAttribute(position, i).normalize()
      n.fromBufferAttribute(normal, i).lerp(outward, .52).normalize()
      normal.setXYZ(i, n.x, n.y, n.z)
    }
    geom.scale(...scale)
    const color = new THREE.Color(tint)
    const rgb = []
    for (let i = 0; i < position.count; i++) {
      const h = position.getY(i) / scale[1]
      const k = .78 + .27 * h
      rgb.push(k * color.r, k * color.g, k * color.b)
    }
    geom.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    b.add('basalt', white, geom, pos, rotation)
  }

  const tints = [0xb7aa98, 0xd2c4ad, 0xb5ada2, 0xbcb2a3, 0xdfcab3, 0xbfb6aa, 0xc4b4a4]
  // Fractured ledges at different elevations. Interleave the boulders along
  // the shore instead of drawing a continuous wall around the playable top.
  for (let j = 0; j < 41; j++) {
    const a = j * 2.39996 + .11 * b.random()
    const drift = (.5 + .5 * sin(3 * a + .68 * cos(5 * a) + phase)) ** 2
    const large = j < 17
    const upper = j < 29
    const altitude = large ? -.15 - .84 * b.random() - .41 * drift
      : upper ? -.047 - 1.9 * b.random() : -1.55 - 1.81 * b.random()
    const shore = large ? .983 : upper ? 1.06 : 1.247
    const [cx, z] = bank(a, shore + .14 * b.random() + .085 * drift)
    const rad = (large ? .86 + .73 * b.random() : .35 + .51 * b.random()) * w / 6
    const ry = large ? 1.08 + 1.29 * b.random() : .45 + .56 * b.random()
    const y = altitude - ry * .82
    const x = final && Math.abs(z) < 2.67 ? Math.min(cx, 3.702 - rad) : cx
    const stretch = .76 + .53 * b.random()
    rock(j % 2 ? 'Granite' : 'Shale', [x, y, z], [rad, ry, rad * stretch],
      [.41 * b.random() - .2, a - .83 * b.random(), .52 * b.random() - .26], tints[j % tints.length])
  }
  if (final) {
    rock('Granite', [.181, -2.526, 3.132], [1.946, 1.678, 1.294], [.13, .49, -.16], 0xb2a999)
    rock('Granite', [2.786, -.958, 1.948], [.958, 1.162, 1.067], [.08, .92, -.137], 0xc7b89d)
    rock('Shale', [3.129, -2.073, 2.068], [.968, 1.461, 1.118], [.13, -.584, .012], 0xafa897)
    rock('Granite', [3.18, -3.492, 1.428], [.633, .513, .665], [.195, .31, .13], 0xdac9b3)
    rock('Pebble', [2.912, -.238, 1.27], [.38, .319, .43], [.06, .8, .19], 0xb1a998)
    rock('Shale', [1.397, -3.342, 3.76], [1.54, .86, 1.008], [-.06, -.75, .315], 0xbbb8a8)
    rock('Shale', [-2.322, -1.744, 1.694], [1.412, 2.06, 1.492], [-.037, -.51, .083], 0x9f9a91)
    beachGrass(b, -.016, -.054, 2.137, .67)
    beachGrass(b, .34, -.089, 2.382, .81)
  }
  for (let j = 0; j < 44; j++) {
    const a = b.random() * TAU
    const edge = .764 + b.random() * .249
    const [x, z] = bank(a, edge)
    const r = (.042 + .31 * b.random() ** 2) * size
    const y = -r * .237 - .308 * Math.max(0, edge - .796) ** 2 / .14
    if (final && x > 1.5 && z > -1.38 && z < 1) continue
    rock('Pebble', [x, y, z], [r * 1.37, r * .835, r], [0, a, -.16], tints[j % tints.length])
  }
  for (const sign of sides) {
    const x = sign * w * .35, z = -d * .358
    beachGrass(b, x, -.044, z, size * 1.13)
    beachGrass(b, x + sign * .28, -.086, z + .32, size * .66)
    beachGrass(b, x - sign * .38, -.039, z - .154, size * .71)
    if (final) rock('Granite', [sign * w * .42, -.046, -1.82], [.427, .176, .339], [0, .62, 0], 0xc1b3a4)
  }
  beachGrass(b, w * .378, -.041, d * .288, size * .73)
  beachGrass(b, w * .315, -.048, d * .344, size * .42)
  starfish(b, [-w * .247, -.002, d * .288], .323 * size)

  const shells = [models.get('Whelk'), models.get('Cockle')]
  for (let i = 0; i < 8; i++) {
    const a = TAU * (i + b.random() * .39) / 8
    const [x, z] = bank(a, .55 + .21 * b.random())
    const s = (.065 + .102 * b.random()) * size
    const part = shells[i % 2]
    if (!part || (final && x > 1.48 && z < .65)) continue
    b.contact([x, .002, z], s * .93, s * .81, .38)
    const y = i % 2 === 0 ? -s * .59 : -.001
    b.local([x, y, z], [0, 2 * a, .034], () => b.add('shell', i % 3 ? 0xfff7ea : 0xc7a892, part.clone()), s)
  }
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
  const size = Math.min(1.08, Math.min(w, d) * .213)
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
        depth: .008, bevelSize: .012, bevelThickness: .003, bevelSegments: 1,
      })
      const scale = size * (under ? 1.11 : 1)
      shape.rotateX(-PI / 2).scale(scale, 1, scale)
      b.add('linen', under ? 0x732e1f : 0xffefcc, shape,
        [0, under ? .022 : .038, offset * size + (under ? .027 : 0)])
    }
  }
}

const builders = { board, sushi, pan, crate, awning, raft, float, dock, sand, sink }

export function platform(kind, w, d) {
  const b = new Builder(w, d, kind)
  builders[kind](b, w, d)
  if (kind === 'pan' || kind === 'awning' || kind === 'float') launchMark(b, w, d)
  return b.result(kind)
}

// A working ferry has an open gangway across its deck. Two lemons sit where
// Finn can "pay" his fare. Keep the planking and hull separate for animation.
export function ferryDeck() {
  const b = new Builder(7, 6, 'ferry')
  planks(b, 6.952, 6, [0xd1bda3, 0xbda98e, 0xf4ddc7, 0xe7d4bf], .022)
  b.box('iron', 0x2b231f, [0, -.564, 0], [6.79, .852, 5.82], .044)
  for (const s of sides) {
    for (let j = 0; j < 3; j++) {
      const tint = j === 1 ? 0xa48d72 : 0xd5b89a
      const y = -.313 - j * .277
      timber(b, tint, [0, y, s * 2.914], [6.94, .266, .161])
      timber(b, tint, [3.4195 * s, y, 0], [5.788, .266, .161], [0, PI / 2, 0])
    }
    for (const t of sides) {
      for (const x of [1.669, 3.277]) {
        b.box('steel', 0x7a7367, [s * x, -.59, t * 2.966], [.138, .81, .042], .015)
        for (const y of [-.297, -.85]) {
          b.rod('metal', 0x9d8a6d, [s * x, y, t * 2.976], [s * x, y, t * 3], .039, .033, 8)
        }
      }
    }
  }
  for (const [x, z, size, turn] of [[-2.327, -1.287, .349, .962], [-1.429, -1.664, .382, -.5]]) {
    const lemon = models.get('Clementine')?.clone()
    if (!lemon) continue
    const p = lemon.attributes.position
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i))
      const tip = Math.exp(-36 * r * r)
      p.setY(i, p.getY(i) * (1.341 + .216 * tip))
    }
    lemon.computeVertexNormals()
    b.local([x, 0, z], [0, turn, 0], () => {
      b.contact([0, .004, 0], 1.62, 1.242, .861)
      b.add('garnish', 0xffffb5, lemon, [0, .994, 0], [0, 0, PI / 2])
      b.oval('paint', 0x78652f, [-1.29, .997, 0], [.084, .076, .063])
    }, size)
  }
  ingredient(b, 'Basil', [-2.528, .01, -1.651], -.84, .849, 0xa5ba8b)
  return b.result('Ferry deck')
}
