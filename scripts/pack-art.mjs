import { compressGLB } from './compress-glb.mjs'
import { readdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import sharp from 'sharp'

// Content-addressed download packs. Each has a little-endian index length,
// a UTF-8 list of [URL, byte length] pairs and the corresponding bytes.
// The original model URLs are still independently usable as a fallback.
function archive(entries) {
  const index = Buffer.from(JSON.stringify(entries.map(([name, data]) => [name, data.length])))
  const size = Buffer.alloc(4)
  size.writeUInt32LE(index.length)
  return gzipSync(Buffer.concat([size, index, ...entries.map(([, data]) => data)]), { level: 9 })
}

export async function packArt() {
  const files = (await readdir('public/models', { recursive: true }))
    .map((p) => p.replaceAll('\\', '/'))
    .sort()
  const groups = { cast: [], sets: [], surfaces: [], kitchen: [], harbor: [] }
  for (const file of files) {
    if (!/\.(glb|webp)$/.test(file)) continue
    const url = './models/' + file
    const data = await readFile('public/models/' + file)
    if (file.endsWith('.glb')) {
      const name = /^(salmon|fish|koi)\.glb$/.test(file) ? 'cast' : 'sets'
      groups[name].push([url, await compressGLB(data)])
      continue
    }
    const kitchen = /\/(butcher|garnish|rice|nori|plank|steel|salmon|skillet|alloy|quarry|glaze|walnut)/.test(
      file,
    )
    const max = /\/(butcher|garnish)/.test(file) ? 768 : kitchen ? 384 : 256
    let preview = data
    if (data.length > 26000) {
      const resized = await sharp(data)
        .resize(max, max, { withoutEnlargement: true, fit: 'inside' })
        .webp({ quality: 82 })
        .toBuffer()
      if (resized.length < data.length * 0.72) {
        preview = resized
        groups[kitchen ? 'kitchen' : 'harbor'].push([url, data])
      }
    }
    groups.surfaces.push([url, preview])
  }
  const filesOut = []
  const packs = { launch: [], details: [] }
  for (const [name, entries] of Object.entries(groups)) {
    const source = archive(entries)
    const hash = createHash('sha256').update(source).digest('hex').slice(0, 12)
    const fileName = 'packs/' + name + '-' + hash + '.bin'
    filesOut.push({ type: 'asset', fileName, source })
    packs[['kitchen', 'harbor'].includes(name) ? 'details' : 'launch'].push({
      file: './' + fileName,
      bytes: source.length,
    })
  }
  return { files: filesOut, packs }
}
