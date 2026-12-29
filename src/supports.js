// Undercarriages follow the platform frame. The landing surface, hazards,
// collision volumes and checkpoint coordinates all stay with the parent.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { sceneryFinish } from './world.js'

const sides = [-1, 1]
const { PI, sin, cos } = Math
const steel = 'alloy', wood = 'weathered'
const silver = 0xbcbebe, iron = 0x363c3f, brass = 0xc49658

// Bake placement, grain and colour into the vertices. Everything sharing a
// finish, including trim and fasteners, becomes one draw per visible platform.
function assemble(root, p) {
  const batches = new Map()
  function part(key, color, g, x, y, z, rotation) {
    if (rotation) g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rotation, 'YXZ')))
    g.translate(x, y, z)
    const n = g.attributes.position.count
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i))
    const hues = new Float32Array(n * 3)
    const col = new T.Color(color)
    for (let i = 0; i < n; i++) col.toArray(hues, i * 3)
    g.setAttribute('color', new T.BufferAttribute(hues, 3))
    if (!batches.has(key)) batches.set(key, [])
    batches.get(key).push(g)
  }
  function bar(key, color, x, y, z, w, h, d, radius = 0, rotation) {
    const g = radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new T.BoxGeometry(w, h, d)
    const { position, uv } = g.attributes
    // Place grain along the beam's longitudinal axis. Vary cuts across the atlas.
    const start = x * .19 + y * .23 + z * .31
    for (let i = 0; i < uv.count; i++) {
      const a = position.getX(i), b = position.getY(i), c = position.getZ(i)
      uv.setXY(i, .5 + (a + .21 * c) * .19, start + (b - c) * .29)
    }
    part(key, color, g, x, y, z, rotation)
  }
  function tube(key, color, x, y, z, length, radius, rotation, segments = 10) {
    const g = new T.CylinderGeometry(radius, radius, length, segments)
    part(key, color, g, x, y, z, rotation)
  }
  function finish() {
    for (const [key, parts] of batches) {
      const mat = key === 'vinyl' ? root.getObjectByName('float/vinyl')?.material : sceneryFinish(key)
      const mesh = new T.Mesh(mergeGeometries(parts), mat ?? new T.MeshStandardMaterial({ vertexColors: true }))
      mesh.name = p.kind + '/support/' + key
      mesh.castShadow = mesh.receiveShadow = true
      root.add(mesh)
    }
  }
  return { part, bar, tube, finish }
}

function servingStand({ bar }, { w, d, y }) {
  const base = -3.5 - y
  const top = -1.79
  const height = top - base
  const x = w / 2 - .54, z = d / 2 - .51
  for (const s of sides) {
    // Lacquered timber under the restaurant trays, with long low stretchers.
    bar(wood, 0x8e512a, 0, top - .12, s * z, 2 * x + .32, .255, .29, .027)
    bar(wood, 0xf8c683, 0, top - .081, s * z + .145 * s, 2 * x, .034, .018)
    bar(wood, 0x6d412e, s * x, base + .42, 0, 2 * z + .26, .17, .19, .019, [0, PI / 2, 0])
    for (const t of sides) {
      bar(wood, 0x7a4228, s * x, base + height / 2, z * t, height, .24, .24, .019, [0, 0, PI / 2])
      bar(wood, 0x322623, s * x, base + .063, z * t, .268, .15, .268, .021)
      bar(wood, 0xca9656, s * x, base + .168, z * t, .249, .064, .25)
    }
  }
  bar(wood, 0x844b2d, 0, base + .413, 0, 2 * x, .142, .165, .016)
}

function burner({ bar, tube }, { w, d, y }) {
  const base = -3.51 - y
  const r = Math.min(w, d) / 2
  const a = r - .8
  // Raised grate on a freestanding range with a brushed-steel control fascia.
  tube(steel, iron, 0, -.963, 0, .314, r - .76, null, 32)
  tube(steel, silver, 0, -1.06, 0, .083, r - .694, null, 32)
  for (let i = 0; i < 12; i++) {
    const angle = i * PI / 6
    bar(steel, 0x222221, (r - .686) * sin(angle), -.96, (r - .686) * cos(angle),
      .193, .305, .398, .034, [0, angle, 0])
  }
  bar(steel, silver, 0, -1.16, 0, 2 * a + .66, .195, 2 * a + .66, .055)
  bar(steel, 0x606769, 0, -1.438, 0, 2 * a + .44, .419, 2 * a + .44, .045)
  bar(steel, iron, 0, -1.683, 0, 2 * a + .389, .075, 2 * a + .389)
  for (const s of sides) {
    bar(steel, 0x767474, s * a, base + .47, 0, 2 * a, .12, .15, 0, [0, PI / 2, 0])
    bar(steel, 0x85827d, 0, base + .47, s * a, 2 * a, .12, .15)
    for (const t of sides) {
      tube(steel, silver, s * a, (base - 1.58) / 2, t * a, -1.58 - base, .115)
      tube(steel, iron, s * a, base + .123, t * a, .246, .13)
    }
    for (const x of [.472, .978, 1.484]) {
      bar(steel, iron, s * x, -1.43, a + .225, .38, .082, .024)
    }
    tube(steel, silver, s * .324, -1.437, a + .228, .084, .177, [PI / 2, 0, 0], 16)
    tube(steel, 0x251e1c, s * .324, -1.437, a + .33, .165, .139, [PI / 2, 0, 0], 16)
    bar(steel, 0xd2472d, s * .324, -1.381, a + .414, .031, .117, .022)
  }
}

function basinStand({ bar, tube }, { w, d, y }, chapter) {
  const x = w / 2 - .62, z = d / 2 - .62
  const line = -3.49 - y
  // The sink has tapered legs and a trap. Give its spindly uprights a
  // rigid perimeter, leaving a clear space below for the existing plumbing.
  for (const s of sides) {
    bar(steel, 0x9ba3a3, 0, -1.076, s * z, 2 * x + .19, .199, .16, .021)
    bar(steel, 0x9ba3a3, s * x, -1.076, 0, 2 * z + .19, .199, .16, .021, [0, PI / 2, 0])
    tube(steel, 0x727679, s * x, line + .68, 0, 2 * z, .061, [PI / 2, 0, 0])
    for (const t of sides) {
      tube(steel, silver, s * x, -1.211, t * z, .177, .154)
      tube(steel, 0x636464, s * x, line + .68, t * z, .119, .138)
      if (chapter) {
        tube(steel, 0x40514b, s * x, line - .04, t * z, 1.18, .197)
        tube(steel, brass, s * x, line + .496, t * z, .088, .215)
      } else tube(steel, iron, s * x, line + .083, t * z, .184, .152)
    }
  }
}

function raftSupport({ bar, part }, { w, d, y }) {
  const x = w * .295
  const band = d / 2 - .386
  const deck = -w / (2 * Math.max(3, Math.floor(w / .885)) + 1) - .144
  const waterline = -3.48 - y
  // Twin narrow sampans have a raked stem, curved bow and flared topsides.
  // Both share the raft's transform so drifting never separates the hulls.
  for (const s of sides) {
    const contour = (height, width, length) => {
      const pts = []
      for (const side of sides) {
        for (let i = 0; i < 8; i++) {
          const a = side * (i / 7 - .5) * PI
          pts.push(x * s + side * (.025 + width * cos(a) ** .59), height, length * sin(a))
        }
      }
      return pts
    }
    const n = 16
    const hull = (top, bottom, color) => {
      const g = new T.BufferGeometry()
      const uv = [], faces = []
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        uv.push(.5 + .25 * top[i * 3 + 2], top[i * 3 + 1] * .26)
        faces.push(i, j, i + n, j, j + n, i + n)
      }
      for (let i = 0; i < n; i++) uv.push(.5 + .25 * bottom[i * 3 + 2], bottom[i * 3 + 1] * .26)
      g.setAttribute('position', new T.Float32BufferAttribute(top.concat(bottom), 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      g.setIndex(faces)
      g.computeVertexNormals()
      part(wood, color, g, 0, 0, 0)
    }
    const l = d / 2 - .09
    const rim = deck - .53
    const sheer = contour(rim, .59, l)
    const stripe = contour(rim - .21, .57, l - .047)
    const bilge = contour(waterline + .4, .376, l - .42)
    const keel = contour(waterline - .56, .204, l - .72)
    hull(sheer, stripe, 0xedcd94)
    hull(stripe, bilge, 0x245852)
    hull(bilge, keel, 0x9c3e25)
    bar(wood, 0x96613c, x * s, deck - .065, 0, 2 * band + .4, .264, .296, .023, [0, PI / 2, 0])
    for (const t of sides) {
      bar(wood, 0x9a6a49, x * s, deck - .327, t * band * .83, .91, .24, .26, .025, [0, 0, PI / 2])
      bar(wood, 0xe0b67b, x * s, deck - .368, t * band * .83, .3, .12, .32, .015)
    }
  }
  for (const t of sides) {
    bar(wood, 0xa67553, 0, deck - .578, t * band * .66, 2 * x + .987, .18, .19, .017)
  }
}

function springFloat({ bar, part, tube }, { w, d, y }) {
  const x = w * .314, z = d * .31
  const waterline = -3.48 - y
  const top = -.654, bottom = waterline + .78
  // A springboard over two inflatable pontoons. Wide straps bind the curved
  // tubes to the lower frame, while bright collars pick out the springs.
  for (const side of sides) {
    const cx = side * x, py = waterline + .122
    const pontoon = new T.CapsuleGeometry(.665, d - 1.345, 4, 16)
    part('vinyl', 0x156576, pontoon, cx, py, 0, [PI / 2, 0, 0])
    bar(steel, iron, cx, bottom, 0, 2 * z + .445, .215, .349, .044, [0, PI / 2, 0])
    bar(steel, 0x55626a, 0, bottom, side * z, 2 * x + .391, .218, .336, .044)
    bar(steel, 0x364147, 0, top, side * z, 2 * x + .367, .209, .322, .042)
    for (const t of sides) {
      tube('vinyl', 0xe3d8ad, cx, py, t * z, .192, .674, [PI / 2, 0, 0], 16)
      const length = top - bottom
      tube(steel, 0x253543, cx, bottom + length * .5, t * z, length, .159)
      for (const h of [top - .136, bottom + .136]) tube(steel, 0xb6a994, cx, h, t * z, .113, .281)
      const pts = []
      for (let i = 0; i <= 35; i++) {
        const a = i * PI / 3.5
        pts.push(new T.Vector3(cx + .208 * cos(a), bottom + .179 + (length - .358) * i / 35, t * z + .208 * sin(a)))
      }
      part('vinyl', 0xf9a039, new T.TubeGeometry(new T.CatmullRomCurve3(pts), 36, .052, 5), 0, 0, 0)
    }
  }
}

const builders = { sushi: servingStand, pan: burner, sink: basinStand, raft: raftSupport, float: springFloat }

export function addSupport(root, p, chapter) {
  const build = builders[p.kind]
  if (!build || p.event === 'end') return
  const fixture = assemble(root, p)
  build(fixture, p, chapter)
  fixture.finish()
}
