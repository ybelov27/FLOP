import { build } from 'vite'
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises'
import { extname } from 'node:path'
import assert from 'node:assert/strict'

// Build the same game without a network. Keep full-resolution source art
// available locally, without a server, an installer or a service worker.
const { output } = await build({
  configFile: false,
  base: './',
  mode: 'offline',
  // A preload link makes Vite emit a standalone file even when CSS also
  // requests it. Remove those hints before Vite decides which art to inline.
  plugins: [
    {
      name: 'single-file-images',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) => html.replace(/<link[^>]*rel="preload"[^>]*>/g, ''),
      },
    },
  ],
  logLevel: 'error',
  define: { __FLOP_PACKS__: 'null' },
  build: { write: false, assetsInlineLimit: 1024 * 1024, copyPublicDir: false },
})
const chunks = output.filter((part) => part.type === 'chunk')
assert.equal(chunks.length, 1)
const js = chunks[0].code
const css = output.find((part) => part.fileName.endsWith('.css')).source
assert(!/url\((?!['"]?data:)/i.test(css), 'Offline game references external styles or images')
assert.deepEqual(
  output
    .filter((file) => file.type === 'asset' && !/\.(?:css|html)$/.test(file.fileName))
    .map((file) => file.fileName),
  [],
)
let html = output.find((part) => part.fileName === 'index.html').source
const data = async (path, mime) =>
  'data:' + mime + ';base64,' + (await readFile('public/' + path)).toString('base64')
html = html
  .replace(/<script type="module"[^>]*><\/script>/g, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
  .replaceAll('./cover-phone.webp', await data('cover-phone.webp', 'image/webp'))
  .replaceAll('./cover.webp', await data('cover.webp', 'image/webp'))
  .replaceAll('./fish.svg', await data('fish.svg', 'image/svg+xml'))

const types = {
  '.glb': 'model/gltf-binary',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.hdr': 'application/octet-stream',
}
const scripts = []
for (const dir of ['models', 'environments', 'audio']) {
  for (const file of (await readdir('public/' + dir, { recursive: true })).sort()) {
    const path = dir + '/' + file.replaceAll('\\', '/')
    const mime = types[extname(path)]
    if (!mime) continue
    const content = (await readFile('public/' + path)).toString('base64')
    scripts.push('<script type="' + mime + '" id="./' + path + '">' + content + '</script>')
  }
}
const notices = []
for (const license of (await readdir('public/licenses')).sort()) {
  notices.push(license + '\n' + (await readFile('public/licenses/' + license, 'utf8')))
}
notices.push(
  'Lighting and chopping block textures from Poly Haven (CC0). See art/README.md in the FLOP source for credits.',
)
scripts.push('<script type="text/plain" id="licenses">' + notices.join('\n\n') + '</script>')
scripts.push('<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>')
html = html.replace('</body>', () => scripts.join('\n') + '\n</body>')
assert.ok(!html.includes('href="./assets/') && !html.includes('src="./assets/'))
await mkdir('outputs', { recursive: true })
await writeFile('outputs/FLOP.html', html)
console.log(
  'Standalone game saved to outputs/FLOP.html (' + (Buffer.byteLength(html) / 1e6).toFixed(1) + ' MB)',
)
