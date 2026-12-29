// Pack the Blender portraits rendered by portraits.py for the locker and HUD.
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
await mkdir('src/ui', { recursive: true })
for (const art of ['finn', 'gordon', 'sumi', 'medal']) {
  await sharp('.cache/cast-ui/final/' + art + '.png')
    .resize(art === 'medal' ? 220 : 512)
    .webp({ quality: 94, alphaQuality: 94, effort: 5, smartSubsample: true })
    .toFile('src/ui/' + art + '.webp')
}
