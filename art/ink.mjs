// Original tapered letter shapes and brushwork for FLOP. The checked-in
// textures are used directly in the game. Run "node art/ink.mjs" to reprint.
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
const dir = 'src/ui'
await mkdir(dir, { recursive: true })
let seed = 314159
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const ellipse = (x, y, w, h, theta = 0) =>
  '<ellipse cx="' +
  x +
  '" cy="' +
  y +
  '" rx="' +
  w +
  '" ry="' +
  h +
  '" transform="rotate(' +
  theta +
  ' ' +
  x +
  ' ' +
  y +
  ')"/>'
const stroke = (d, w = 1) => '<path d="' + d + '" stroke="white" fill="none" stroke-width="' + w + '"/>'
const shape = (d) => '<path fill-rule="evenodd" d="' + d + '"/>'
const series = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')

// Multiple layers of dry pigment, bristles and paper tooth. Distort the
// painted outline once, offline, to keep the in-game compositor inexpensive.
async function print(name, w, h, body, wear = 1, scale = 2) {
  const width = w * scale,
    height = h * scale
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      width +
      '" height="' +
      height +
      '" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '"><g fill="white">' +
      body +
      '</g></svg>',
  )
  const pixels = await sharp(svg).ensureAlpha().extractChannel(3).raw().toBuffer()
  const output = Buffer.alloc(width * height * 4, 255)
  function grain(dx, dy) {
    const W = Math.ceil(width / dx) + 2
    const paper = Float32Array.from({ length: W * (Math.ceil(height / dy) + 2) }, () => rand() - 0.5)
    return (x, y) => {
      const X = x / dx,
        Y = ((y + height) % height) / dy,
        i = Math.floor(X),
        j = Math.floor(Y),
        a = X - i,
        b = Y - j,
        k = i + j * W
      return (
        (paper[k] * (1 - a) + paper[k + 1] * a) * (1 - b) +
        (paper[k + W] * (1 - a) + paper[k + 1 + W] * a) * b
      )
    }
  }
  const low = grain(24, 18),
    mid = grain(6, 5),
    fuzz = grain(2, 2),
    hair = grain(31, 2.2)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x,
        u = fuzz(x, y),
        v = mid(x, y),
        k = low(x, y),
        rough = hair(x, y + x * 0.055 - (x / width) * height * 0.066)
      const dx = Math.round((u * 2.3 + v * 3.2 + k * 3.7 + (rand() - 0.5) * 1.7) * wear)
      const dy = Math.round((u * 2 + mid(y % width, x % height) * 2.2 + k * 2.7 + (rand() - 0.5) * 2) * wear)
      const p = i + dy * width + dx
      const fleck = u * 0.5 + v * 0.24 + rough * 0.16 + k * 0.1 + rand() * 0.28 - 0.14
      const missing = Math.min(1, Math.max(0, (fleck - 0.339) * 11 * wear))
      const a = !pixels[p] || p < 0 || p >= pixels.length ? 0 : pixels[p] * (1 - missing)
      output[i * 4 + 3] = Math.max(0, Math.min(255, Math.round(a / 22) * 22))
    }
  await sharp(output, { raw: { width, height, channels: 4 } })
    .webp({ lossless: true, effort: 6 })
    .toFile(dir + '/' + name + '.webp')
}

const f = shape(
  'M-28 29 Q36 12 171 6 L166 22 L171 19 L154 62 L83 70 L80 105 L143 98 L133 147 L77 154 L68 246 L56 241 L51 248 L14 251 L20 87 L18 75 L-11 81 L-7 72 L-20 74 L-15 63 Z',
)
const l = shape(
  'M176 19 L235 12 L230 66 L219 189 Q247 185 262 184 L262 194 L268 194 L278 239 L150 247 L164 89 Z',
)
const o = shape(
  'M365 6 Q447 -10 456 46 C473 128 448 235 365 244 C299 251 272 214 275 150 C278 77 303 21 365 6 Z M369 58 C391 46 404 62 399 105 C393 158 387 194 357 193 C330 192 335 156 342 115 Q352 67 369 58Z',
)
const p = shape(
  'M467 22 Q521 0 567 6 C633 13 660 76 625 130 C601 167 564 174 525 179 L520 237 L507 233 L498 242 L457 247 L473 70 L460 72 Z M535 60 L529 128 C575 120 592 91 574 66 Q566 56 535 60Z',
)
const details = [
  ['M-36 32Q38 12 144 6', 2.3],
  ['M-19 78 L32 70', 2.6],
  ['M6 251L14 123', 2],
  ['M75 219L71 253', 2.8],
  ['M160 67L91 71', 1],
  ['M74 158 L120 152', 1.3],
  ['M167 36L151 179', 2.2],
  ['M164 253L273 243', 1.7],
  ['M239 19L229 106', 1.2],
  ['M219 186L260 180', 1.5],
  ['M277 183Q263 69 327 28', 2.2],
  ['M384 194Q397 183 405 125', 1.8],
  ['M372 249Q431 235 450 164', 2],
  ['M451 232L467 77', 1.6],
  ['M534 171Q647 168 645 70', 1.6],
  ['M524 244L528 195', 2],
]
  .map(([d, w]) => stroke(d, w))
  .join('')
const flecks = series(74, (i) => {
  const [x, y] = [
    [17, 244],
    [142, 238],
    [460, 235],
    [-13, 55],
    [310, 215],
    [449, 41],
    [161, 148],
    [56, 240],
  ][i % 8]
  return ellipse(
    x + (rand() - 0.5) * 57,
    y + (rand() - 0.45) * 47,
    0.4 + rand() ** 3 * 2.2,
    0.7 + rand() ** 3 * 4,
    rand() * 30,
  )
})
const drips = shape(
  'M675 103 C699 63 728 38 736 54 C746 73 703 91 675 103 Z M682 116 C728 103 747 111 741 123 C737 132 706 119 682 116Z M663 80 C668 39 678 16 691 23 C705 32 680 61 663 80Z',
)
const logo =
  '<g transform="matrix(1 -.075 -.194 1 77 81)">' +
  f +
  l +
  o +
  '<g transform="translate(10 0)">' +
  p +
  '</g>' +
  details +
  flecks +
  '</g><g transform="translate(74 -7) rotate(-12 680 70)">' +
  drips +
  '</g>'
await print('wordmark', 838, 362, logo, 1, 3)

function brush() {
  const base = shape(
    'M36 9 Q226 2 590 7 L643 6 L633 11 L690 10 L672 23 L684 24 L657 51 L674 51 L640 76 L668 75 L620 100 Q314 98 224 99 L36 102 L43 96 L15 97 L22 86 L12 86 L35 65 L14 66 L26 42 L20 37 L36 18 L27 21 Z',
  )
  const edges = series(65, (i) => {
    const y = 6 + rand() * 96,
      x = rand() * 50
    return (
      stroke(
        'M' + x + ' ' + y + 'l' + (55 + rand() * 110) + ' ' + (-1 - rand() * 4),
        rand() ** 1.4 * 5 + 0.22,
      ) +
      stroke(
        'M' +
          (486 + rand() * 97) +
          ' ' +
          y +
          'L' +
          (580 + rand() * (130 - 0.42 * y)) +
          ' ' +
          (y - 3 + rand() * 6),
        0.45 + rand() * 4.1,
      )
    )
  })
  return (
    base +
    edges +
    series(185, (i) => {
      const x = i % 2 ? 655 + rand() * 62 : rand() * 38
      return ellipse(x, 7 + rand() * 97, 0.3 + rand() ** 3 * 3.5, 0.35 + rand() ** 5 * 1.6, -rand() * 12)
    })
  )
}
await print('swipe', 728, 112, brush(), 1.22)
const dash =
  shape('M14 27 Q151 -9 587 13 Q406 12 420 16 L577 19 Q390 25 154 34 L226 26 L23 41Z') +
  series(22, (i) =>
    stroke(
      'M' +
        rand() * 180 +
        ' ' +
        (22 + rand() * 19) +
        ' Q304 ' +
        rand() * 23 +
        ' ' +
        (376 + rand() * 215) +
        ' ' +
        (6 + rand() * 15),
      rand() * 1.8,
    ),
  )
await print('stroke', 600, 48, dash, 0.8)
