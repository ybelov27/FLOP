// Playable set pieces. All dimensions are in metres, with local y=0 at the
// landing plane. Combine each material's details in one indexed mesh so that
// garnishes and hardware don't each add a draw call.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const PI = Math.PI
const TAU = PI * 2
const { cos, sin } = Math
const sides = [-1, 1]
const white = 0xffffff
const materials = new Map()
const finishes = {
  paint: { roughness: .55 },
  leaf: { roughness: .55, side: THREE.DoubleSide },
  satin: { roughness: .32, metalness: .16 },
  enamel: { roughness: .22, metalness: .08, clearcoat: .46, clearcoatRoughness: .21 },
  juice: { roughness: .26, clearcoat: .28, clearcoatRoughness: .16 },
  metal: { roughness: .24, metalness: .82 },
  iron: { roughness: .54, metalness: .52 },
  rubber: { roughness: .4, clearcoat: .16, clearcoatRoughness: .34 },
  butcher: { texture: 'butcher', relief: 1.05 },
  plank: { texture: 'plank', relief: 1.1 },
  sand: { texture: 'sand', relief: 1.2 },
  rice: { texture: 'rice', relief: .95 },
  salmon: { texture: 'salmon', relief: .8, clearcoat: .35, clearcoatRoughness: .23 },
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
      const map = loader.load('./models/props/' + texture + suffix + '.webp')
      map.wrapS = map.wrapT = THREE.RepeatWrapping
      map.anisotropy = 4
      return map
    }
    options.map = load('')
    options.map.colorSpace = THREE.SRGBColorSpace
    options.normalMap = load('-n')
    options.normalScale = new THREE.Vector2(relief, relief)
    options.roughnessMap = load('-r')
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
      mesh.castShadow = mesh.receiveShadow = key !== 'contact'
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

function sprig(b, pos, angle, size) {
  b.local(pos, [0, angle, 0], () => {
    b.contact([0, .001, -.55], .41, .75, .29)
    b.tube('leaf', 0x83b32e, [[0, .014, 0], [.03, .046, -.35], [-.09, .12, -.88]], .016, 7)
    for (let i = 0; i < 7; i++) {
      const sign = i % 2 ? 1 : -1
      const t = i / 7
      leaf(b, [0x41811b, 0x679f1b, 0x196c25][i % 3], [.02 - .08 * t ** 2, .026 + .08 * t, -.23 - .57 * t],
        [.13 + b.random() * .38, sign * (1.2 - t * .8), .35 * sign], .48 - t * .16, .25 - t * .09)
    }
  }, size)
}

function lemon(b, pos, angle, size, half = false) {
  b.local(pos, [0, angle, 0], () => {
    const height = half ? .37 : .13
    b.contact([0, 0, 0], .64, .64, half ? .54 : .69)
    if (half) {
      b.add('juice', 0xffbd05, new THREE.SphereGeometry(.5, 32, 10, 0, TAU, PI / 2, PI / 2)
        .scale(1, .75, 1), [0, height, 0])
    } else {
      b.rod('juice', 0xffb505, [0, .008, 0], [0, height, 0], .476, .5, 32)
    }
    b.rod('juice', 0xffca11, [0, height - .006, 0], [0, height + .014, 0], .5, .492, 32)
    b.rod('juice', 0xfff2b3, [0, height + .012, 0], [0, height + .022, 0], .46, .453, 32)
    for (let j = 0; j < 10; j++) {
      const theta = j * TAU / 10
      const sector = new THREE.CylinderGeometry(.407, .416, .012, 6, 1, false, theta + .019, TAU / 10 - .04)
      b.add('juice', j % 3 ? 0xffd423 : 0xffe044, sector, [0, height + .025, 0])
      for (let k = 0; k < 4; k++) {
        const a = theta + .105 + k * .135
        const r = .21 + .08 * b.random()
        b.oval('juice', k % 2 ? 0xffeb73 : 0xffd330,
          [r * sin(a), height + .031, r * cos(a)], [.012, .005, .072 + .046 * b.random()], [0, a, 0], 6)
      }
    }
    b.rod('juice', 0xfff2b3, [0, height + .03, 0], [0, height + .036, 0], .067, .054)
    for (const s of sides) b.oval('juice', 0xfff4be, [s * .165, height + .038, .09 * s], [.023, .012, .051], [0, s * 1.2, 0])
  }, size)
}

function board(b, w, d) {
  b.box('butcher', 0xedcda4, [0, -.215, 0], [w, .43, d], .11, null, 2)
  b.add('paint', 0xbd733e, rim([[w - .4, d - .4, .31, .002],
    [w - .48, d - .48, .27, .004], [w - .52, d - .52, .25, .001]]))
  b.add('paint', 0xf1b96a, rim([[w - .52, d - .52, .25, .001],
    [w - .55, d - .55, .235, .002]]))
  b.box('iron', 0x526170, [0, -.465, 0], [w - .15, .11, d - .15], .05)
  b.box('metal', 0xcad5d4, [0, -.56, 0], [w - .06, .14, d - .06], .055)
  b.box('paint', 0x204049, [0, -2.71, 0], [w - .46, 4.19, d - .46], .09)
  for (const s of sides) {
    const x = s * (w / 2 - .48)
    for (const t of sides) {
      const z = t * (d / 2 - .48)
      b.rod('metal', 0xe4a359, [x, -.03, z], [x, .007, z], .062)
      b.rod('metal', 0x804616, [x, .006, z], [x, .008, z], .026, .026, 6)
      b.rod('metal', 0x9eb3b7, [x + s * .22, -4.8, z + t * .22], [x + s * .22, -.6, z + t * .22], .105)
    }
    b.box('satin', 0x35626b, [s * (w / 4 - .12), -1.8, d / 2 - .22],
      [w / 2 - .3, 2.21, .085], .042)
    b.box('metal', 0xdadcd2, [s * .29, -1.37, d / 2 - .14], [.075, .77, .11], .035)
    for (let k = 0; k < 3; k++) {
      b.box('paint', 0x1d4148, [s * (w / 4 - .1), -2.24 - k * .14, d / 2 - .169],
        [w * .23, .057, .025], .012)
    }
    b.box('satin', 0x284b4e, [s * (w / 4 - .12), -3.46, d / 2 - .22],
      [w / 2 - .3, .99, .085], .042)
    b.box('metal', 0xbcc7c8, [s * (w / 4 - .12), -3.11, d / 2 - .16],
      [w / 4, .08, .088], .036)
  }

  // The opening shot sits almost at board height. Keep the central lane clear
  // while bringing the lemon flesh, torn herbs and salt crystals into focus.
  const size = Math.min(1, Math.min(w, d) / 4.9)
  const left = -w / 2 + .45 + .58 * size
  const rear = -d / 2 + .46 + .63 * size
  const hero = w >= 7.5 && d >= 6.5
  lemon(b, [hero ? .45 : left, .006, rear], .3, 1.04 * size, true)
  lemon(b, [hero ? 1.22 : left + size * .83, .009, rear + .48 * size], .76, .9 * size)
  sprig(b, [hero ? -.48 : left - .27 * size, .009, rear + .34 * size], .15, size)
  sprig(b, [-left + .2 * size, .006, d * .18], .96, 1.07 * size)
  if (hero) {
    sprig(b, [-1.83, .02, 1.64], -.68, 1.18)
    sprig(b, [-1.74, .02, 1.64], .44, 1.36)
    lemon(b, [-2.47, .007, .07], -.73, .92)
    lemon(b, [-2.88, .02, -.84], .33, .85, true)
    sprig(b, [2.37, .005, -.76], 1.2, .98)
  }
  const count = hero ? 62 : 14
  for (let i = 0; i < count; i++) {
    const angle = TAU * b.random()
    const r = .52 + .30 * b.random()
    const x = r * (w / 2 - .12) * cos(angle), z = r * (d / 2 - .12) * sin(angle)
    if (i % 3 === 0) {
      const r = size * (.036 + .026 * b.random())
      b.contact([x, .003, z], 1.61 * r, 1.61 * r, .67)
      b.add('paint', [0x502d20, 0x913827, 0x33241b][i % 5 % 3], new THREE.IcosahedronGeometry(r, 0), [x, .84 * r, z])
    } else {
      const r = (.016 + .032 * b.random()) * size
      b.box('paint', 0xffefda, [x, r * .44, z], [r, r * .77, r], 0, [b.random(), angle, b.random()])
    }
  }
}

function sushi(b, w, d) {
  // Salmon hangs beyond a mound of packed rice on a dark lacquer serving tray.
  b.box('enamel', 0x401b20, [0, -1.35, 0], [w, .17, d], .085)
  b.box('satin', 0xd69436, [0, -1.32, 0], [w + .014, .036, d + .014], .018)
  b.box('enamel', 0x210f1c, [0, -1.59, 0], [w - .48, .42, d - .48], .135)
  const rice = new RoundedBoxGeometry(w - .23, .935, d - .25, 3, .39)
  const { uv, normal } = rice.attributes
  for (let i = 0; i < uv.count; i++) {
    // Each box face has its own UV square. Keep a similar grain size on the
    // short verticals as on the horizontal faces.
    if (Math.abs(normal.getY(i)) < .83) uv.setY(i, uv.getY(i) * .24)
  }
  b.add('rice', white, rice, [0, -.863, 0])
  b.box('salmon', white, [0, -.255, 0], [w, .51, d], .235, null, 3)
  // One continuous nori ribbon folded around the curved salmon edges.
  const p = [], uvs = [], f = [], wrap = []
  wrap.push([-d / 2 - .015, -1.274])
  for (const sign of sides) {
    for (let j = 0; j <= 6; j++) {
      const t = (sign === -1 ? 6 - j : j) * PI / 12
      wrap.push([sign * (d / 2 - .235 + .25 * sin(t)), -.235 + .25 * cos(t)])
    }
  }
  wrap.push([d / 2 + .015, -1.274])
  for (const [j, [z, y]] of wrap.entries()) {
    const v = (z + d / 2 + (z > 0 ? -y : y)) * 1.26
    p.push(-w * .071, y, z, w * .071, y, z)
    uvs.push(0, v, 1, v)
    if (j) f.push(j * 2 - 2, j * 2, j * 2 - 1, j * 2, j * 2 + 1, j * 2 - 1)
  }
  b.add('canvas', 0x274034, surface(p, uvs, f))
  for (let j = 0; j < 27; j++) {
    const sign = j % 2 ? -1 : 1
    const x = sign * w * (.2 + .21 * b.random())
    const z = d * (.32 + .09 * b.random()) * (b.random() < .5 ? -1 : 1)
    b.oval('paint', j % 4 ? 0xffefbc : 0x312623, [x, .013, z], [.035, .021, .069], [0, j * 1.607, 0], 6)
  }
  b.contact([-w * .35, .004, -d * .32], .47, .48, .53)
  for (let j = 0; j < 3; j++) {
    leaf(b, [0x619933, 0x63ad3c, 0x419136][j], [-w * .348, .014, d * -.32],
      [.24 + .24 * j, -.6 + .64 * j, .16], .56, .31)
  }
  b.oval('paint', 0x9ac842, [-w * .326, .10, d * -.255], [.22, .15, .25])
  b.oval('paint', 0xb1d94b, [-w * .326, .212, d * -.255], [.16, .103, .17])
}

function pan(b, w, d) {
  const r = Math.min(w, d) * .27
  b.add('enamel', 0xe92619, rim([[w - .95, d - .95, r - .4, -.73],
    [w - .63, d - .63, r - .29, -.68], [w - .39, d - .39, r - .17, -.56],
    [w - .19, d - .19, r - .09, -.34], [w, d, r, .037],
    [w - .02, d - .02, r, .124], [w - .08, d - .08, r, .145]], 12, 'b'))
  b.add('metal', 0xe6dfd1, rim([[w, d, r, .1], [w, d, r, .162],
    [w - .075, d - .075, r - .037, .18], [w - .144, d - .144, r - .072, .15]], 12))
  b.add('iron', 0x354751, rim([[w - .144, d - .144, r - .072, .15],
    [w - .25, d - .25, r - .124, .086], [w - .41, d - .41, r - .2, .005],
    [w - .55, d - .55, r - .27, 0]], 12, 't'))
  b.add('metal', 0x979797, rim([[w - 1.02, d - 1.02, r - .4, -.823],
    [w - .92, d - .92, r - .39, -.79], [w - .92, d - .92, r - .39, -.704]], 12, 'b'))
  b.rod('enamel', 0xba2428, [0, -.01, 0], [0, .009, 0], .7, .68, 32)
  b.rod('satin', 0xea4220, [0, .01, 0], [0, .015, 0], .54, .54, 32)
  for (const sign of sides) {
    b.box('metal', 0xf0dfca, [sign * (w / 2 + .02), -.19, 0], [.44, .25, .7], .094)
    b.tube('enamel', 0xe83e23, [[sign * (w / 2), -.21, -.25], [sign * (w / 2 + .46), -.12, -.47],
      [sign * (w / 2 + .66), -.05, -.42], [sign * (w / 2 + .66), -.05, .42],
      [sign * (w / 2 + .46), -.12, .47], [sign * (w / 2), -.21, .25]], .101, 32, 10)
    for (const side of sides) {
      b.oval('metal', 0xdedbd2, [sign * (w / 2 - .15), .081, side * .17], [.082, .045, .061])
    }
  }
  const x = -w / 2 + .85, z = -d / 2 + .82
  b.oval('juice', 0xf3b12f, [x, .002, z], [.39, .028, .34])
  b.box('juice', 0xffe06a, [x, .12, z], [.44, .225, .39], .064, [0, .63, 0])
  for (let j = 0; j < 11; j++) {
    const r = .035 + .03 * b.random()
    b.oval('juice', 0xffde7d, [x + .32 * cos(j * .53), .022, z + .3 * sin(j * .53)], [r, r, r], null, 6)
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
  b.add('enamel', 0x44a6a6, rim([[w - .95, d - .95, r - .4, -.99],
    [w - .68, d - .68, r - .31, -.93], [w - .27, d - .27, r - .12, -.76],
    [w - .13, d - .13, r, -.53]], 8, 'b'))
  b.add('enamel', 0xfffbe5, rim([[w - .13, d - .13, r, -.53],
    [w, d, r, -.142], [w, d, r, .048], [w - .047, d - .047, r, .128],
    [w - .136, d - .136, r - .057, .16], [w - .448, d - .448, r - .15, .16],
    [w - .533, d - .533, r - .19, .12], [w - .615, d - .615, r - .23, -.032]], 8, 't'))
  b.add('metal', 0xffbd4a, rim([[w, d, r, .042], [w + .011, d + .011, r, .085],
    [w - .029, d - .029, r, .122]]))
  b.rod('metal', 0x8e9c81, [0, -2.17, 0], [0, -.985, 0], .112, .149)
  b.tube('metal', 0xc3b39b, [[0, -2.1, 0], [0, -2.4, 0],
    [0, -2.58, -.24], [0, -2.42, -.55], [0, -2.22, -.57], [0, -2.16, -d / 2 + .42]], .113, 18)
  b.rod('metal', 0x8e9c81, [0, -6, -d / 2 + .42], [0, -2.066, -d / 2 + .42], .127)
  // Offset the tap so Finn's landing line and the camera are unobstructed.
  const x = -w / 2 + .21, z = -d * .18
  b.rod('metal', 0xffbb56, [x, .13, z], [x, .256, z], .169, .123, 16)
  b.tube('metal', 0xffc56c, [[x, .204, z], [x, .935, z], [x + .085, 1.114, z],
    [x + .29, 1.181, z], [x + .49, 1.114, z], [x + .56, .967, z]], .069, 21, 10)
  b.rod('metal', 0xc9e3da, [x + .56, .887, z], [x + .56, .995, z], .087, .095)
  for (const s of sides) {
    const zz = z + s * .451
    b.rod('metal', 0xe8b468, [x, .14, zz], [x, .346, zz], .107, .061)
    b.box('metal', 0xeac679, [x, .34, zz], [.294, .085, .085], .036)
    b.box('metal', 0xeac679, [x, .34, zz], [.085, .085, .294], .036)
    b.rod('enamel', s > 0 ? 0xd73d3d : 0x007ecf, [x, .36, zz], [x, .409, zz], .054)
  }
  for (const s of sides) for (const t of sides) {
    const x = s * (w / 2 - .62), z = t * (d / 2 - .62)
    b.rod('metal', 0xd8b375, [x, -5.85, z], [x, -.97, z], .073, .138)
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
