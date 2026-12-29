// Delivery-only transformation for FLOP's self-contained Blender exports.
// Original artist assets and all material/scene names stay untouched.
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
import sharp from 'sharp'

const align = (n) => Math.ceil(n / 4) * 4
const mesh = 'EXT_meshopt_compression'
const webp = 'EXT_texture_webp'

function requireExtension(root, name) {
  for (const key of ['extensionsUsed', 'extensionsRequired']) {
    root[key] ??= []
    if (!root[key].includes(name)) root[key].push(name)
  }
}

function setBounds(accessor, packed, ext) {
  if (!accessor.min && !accessor.max) return
  const { count, byteStride, mode, filter } = ext
  const view = new Uint8Array(byteStride * count)
  MeshoptDecoder.decodeGltfBuffer(view, count, byteStride, packed, mode, filter)
  const values = new Float32Array(view.buffer)
  const width = byteStride / 4
  const min = Array(width).fill(Infinity)
  const max = Array(width).fill(-Infinity)
  for (let i = 0; i < values.length; i++) {
    const k = i % width
    min[k] = Math.min(min[k], values[i])
    max[k] = Math.max(max[k], values[i])
  }
  accessor.min = min
  accessor.max = max
}

async function imageBuffer(g, id, source) {
  // Keep every channel in the original normal and gloss maps. Only encode
  // base colours with high-quality chroma subsampling. Never resize maps.
  const image = g.images.findIndex((i) => i.bufferView === id)
  const textures = g.textures.filter((t) => t.source === image)
  const color = g.materials.some((m) => {
    const ref = m.pbrMetallicRoughness?.baseColorTexture
    return ref && g.textures[ref.index]?.source === image
  })
  if (image < 0 || !textures.length || source.length < 30000) return source
  const next = await sharp(source)
    .webp(color ? { quality: 94, smartSubsample: true, effort: 5 } : { lossless: true, effort: 5 })
    .toBuffer()
  if (next.length >= source.length * 0.94) return source
  g.images[image].mimeType = 'image/webp'
  for (const texture of textures) {
    texture.extensions = { ...texture.extensions, [webp]: { source: image } }
    delete texture.source
  }
  requireExtension(g, webp)
  return next
}

export async function compressGLB(glb) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])
  const n = glb.readUInt32LE(12)
  const g = JSON.parse(glb.subarray(20, 20 + n))
  const source = glb.subarray(28 + n)
  if (g.buffers.length !== 1 || g.buffers[0].uri || g.extensionsUsed?.includes(mesh)) {
    throw Error('Expected an uncompressed, single-buffer GLB')
  }
  const semantics = new Map()
  for (const m of g.meshes)
    for (const p of m.primitives) {
      if ((p.mode ?? 4) !== 4 || p.indices === undefined) throw Error('Expected indexed triangles')
      for (const [kind, id] of Object.entries({ ...p.attributes, index: p.indices })) {
        const a = g.accessors[id]
        if (a.byteOffset || g.bufferViews[a.bufferView].byteStride)
          throw Error('Expected noninterleaved views')
        semantics.set(a.bufferView, [kind, a])
      }
    }
  const out = []
  let compressed = 0,
    raw = 0
  for (const [id, v] of g.bufferViews.entries()) {
    const start = v.byteOffset || 0
    let data = source.subarray(start, start + v.byteLength)
    const [kind, acc] = semantics.get(id) || []
    if (kind) {
      const mode = kind === 'index' ? 'TRIANGLES' : 'ATTRIBUTES'
      const byteStride = data.length / acc.count
      let filter = 'NONE'
      if (acc.componentType === 5126) {
        const values = new Float32Array(data.buffer, data.byteOffset, data.length / 4)
        // Exponential encoding restores the original sRGB/linear conventions,
        // metre scale and UV units directly into floats. No node transforms.
        const precision = kind === 'POSITION' ? 21 : 18
        data = MeshoptEncoder.encodeFilterExp(values, acc.count, byteStride, precision, 'SharedComponent')
        filter = 'EXPONENTIAL'
      }
      const bytes = MeshoptEncoder.encodeGltfBuffer(data, acc.count, byteStride, mode)
      const ext = {
        buffer: 0,
        byteOffset: compressed,
        byteLength: bytes.length,
        byteStride,
        count: acc.count,
        mode,
        filter,
      }
      if (acc.componentType === 5126) setBounds(acc, bytes, ext)
      v.extensions = { ...v.extensions, [mesh]: ext }
      v.buffer = 1
      v.byteOffset = raw
      raw += align(v.byteLength)
      data = Buffer.from(bytes)
    } else {
      if (!g.images?.some((i) => i.bufferView === id)) throw Error('Unexpected untyped buffer view')
      data = await imageBuffer(g, id, data)
      v.byteOffset = compressed
      v.byteLength = data.length
    }
    out.push(data, Buffer.alloc(align(data.length) - data.length))
    compressed += align(data.length)
  }
  g.buffers[0].byteLength = compressed
  g.buffers.push({ byteLength: raw, extensions: { [mesh]: { fallback: true } } })
  requireExtension(g, mesh)
  const json = Buffer.from(JSON.stringify(g))
  const len = align(json.length)
  const header = Buffer.alloc(28 + len, 32)
  header.write('glTF')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(header.length + compressed, 8)
  header.writeUInt32LE(len, 12)
  header.write('JSON', 16)
  json.copy(header, 20)
  header.writeUInt32LE(compressed, 20 + len)
  header.write('BIN\0', 24 + len)
  return Buffer.concat([header, ...out])
}
