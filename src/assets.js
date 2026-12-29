import { resource } from './resource.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
const packs = typeof __FLOP_PACKS__ === 'undefined' ? null : __FLOP_PACKS__
const packed = new Map()
const surfaces = new Map()
const queue = []
let active = 0,
  finished = 0,
  total = 0
let update = () => {}

async function fetchPack(pack, progress) {
  const response = await fetch(pack.file, { priority: progress ? 'high' : 'low' })
  if (!response.ok) throw new Error('Pack unavailable')
  const stream = progress
    ? response.body.pipeThrough(
        new TransformStream({
          transform(chunk, controller) {
            progress(chunk.length)
            controller.enqueue(chunk)
          },
        }),
      )
    : response.body
  const raw = await new Response(stream.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const indexSize = new DataView(raw).getUint32(0, true)
  let offset = 4 + indexSize
  const contents = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, indexSize)))
  const items = []
  for (const [url, len] of contents) {
    const type = url.endsWith('.glb') ? 'model/gltf-binary' : 'image/webp'
    items.push([url, new Blob([new Uint8Array(raw, offset, len)], { type })])
    offset += len
  }
  return items
}

export async function prepareAssets(progress) {
  // Older browsers and the development server can use the original GLBs and
  // maps directly. If a pack fails, the other packs still provide their files.
  if (!packs || typeof DecompressionStream === 'undefined') {
    update = progress
    return
  }
  const size = packs.launch.reduce((a, p) => a + p.bytes, 0)
  let received = 0
  const report = (bytes) => {
    received += bytes
    progress(0.8 * Math.min(1, received / size))
  }
  await Promise.all(
    packs.launch.map(async (pack) => {
      try {
        const assets = await fetchPack(pack, report)
        for (const [url, file] of assets) packed.set(url, file)
      } catch {
        console.warn('Loading art individually', pack.file)
      }
    }),
  )
  update = (ratio) => progress(0.8 + 0.2 * ratio)
}

async function withBlob(file, task) {
  const url = URL.createObjectURL(file)
  try {
    return await task(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

// The first 3D frame already has a color, normal and roughness texture per
// surface. Replace their images in place, preserving each material's sampler
// and shader settings. Spread large GPU uploads across multiple frames.
export async function streamDetails() {
  packed.clear()
  if (!packs || !surfaces.size) return
  for (const pack of packs.details) {
    try {
      const entries = await fetchPack(pack)
      for (const [url, file] of entries) {
        const map = surfaces.get(url)
        if (!map) continue
        const image = await withBlob(file, async (src) => {
          const img = new Image()
          img.src = src
          await img.decode()
          return img
        })
        // Three allocates immutable storage at the initial mip size. Free
        // that storage before uploading a higher-resolution image.
        map.dispose()
        map.image = image
        map.needsUpdate = true
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
    } catch {
      console.warn('High resolution texture pack unavailable', pack.file)
    }
  }
  surfaces.clear()
}

// Limit simultaneous decodes on phones. A dropped request can be retried
// individually without forcing the player to redownload the other assets.
export function loadAsset(loader, url) {
  total++
  return new Promise((resolve, reject) => {
    queue.push(async () => {
      try {
        let result
        const file = packed.get(url)
        try {
          if (file) {
            loader.setMeshoptDecoder?.(MeshoptDecoder)
            result = await withBlob(file, (src) => loader.loadAsync(src))
          } else result = await loader.loadAsync(resource(url))
        } catch {
          if (!file) await new Promise((done) => setTimeout(done, 320))
          result = await loader.loadAsync(resource(url))
        }
        if (file && result.isTexture) surfaces.set(url, result)
        update(++finished / total)
        resolve(result)
      } catch (err) {
        reject(err)
      } finally {
        active--
        pump()
      }
    })
    pump()
  })
}
function pump() {
  while (active < 8 && queue.length) {
    active++
    queue.shift()()
  }
}
