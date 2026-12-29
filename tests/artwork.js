import assert from 'node:assert/strict'

// Broken CSS images don't raise a page error. Ask the browser to decode the
// real computed URLs including the data URIs in the standalone HTML edition.
export async function checkPictures(page, selector, count) {
  const decoded = await page.evaluate(async (selector) => {
    const pictures = [...document.querySelectorAll(selector)]
    return Promise.all(
      pictures.map(async (el) => {
        const bg = getComputedStyle(el).backgroundImage
        const img = new Image()
        img.src = bg.slice(4, -1).replace(/^["']|["']$/g, '')
        await img.decode()
        return img.naturalWidth > 0 && img.naturalHeight > 0
      }),
    )
  }, selector)
  assert.deepEqual(decoded, Array(count).fill(true), selector)
}

export function titleCheck(page, portrait) {
  return async (fish) => {
    const result = await page.evaluate(
      async ({ fish, portrait }) => {
        const image = document.querySelector('#cover img')
        await image.decode()
        const source = image.currentSrc
        const fresh = window.lastTitle !== source
        window.lastTitle = source
        const correct =
          source.startsWith('data:image/webp') ||
          source.includes('cover-' + fish + (portrait ? '-phone' : ''))
        return { fresh, correct, portrait: image.naturalHeight > image.naturalWidth, hidden: image.hidden }
      },
      { fish, portrait },
    )
    assert.deepEqual(result, { fresh: true, correct: true, portrait, hidden: false }, fish + ' title art')
  }
}
