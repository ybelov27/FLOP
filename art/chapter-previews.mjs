// Small, complete prints stay visible under slow or interrupted downloads.
import sharp from 'sharp'

for (const name of ['kitchen', 'market', 'pier']) {
  await sharp('src/ui/' + name + '.webp')
    .resize(256, 144)
    .webp({ quality: 65, effort: 6 })
    .toFile('src/ui/' + name + '-preview.webp')
}
