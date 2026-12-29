import { defineConfig } from 'vite'
import { packArt } from './scripts/pack-art.mjs'
export default defineConfig(async ({ command }) => {
  if (command !== 'build') return { define: { __FLOP_PACKS__: 'null' } }
  const { files, packs } = await packArt()
  return {
    define: { __FLOP_PACKS__: JSON.stringify(packs) },
    plugins: [
      {
        name: 'flop-art-packs',
        generateBundle() {
          for (const file of files) this.emitFile(file)
        },
      },
    ],
  }
})
