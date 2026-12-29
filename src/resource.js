// The standalone edition embeds each original asset in a non-executable
// script element. Decode on first use, then reuse its URL for this page.
const resources = new Map()
export function resource(path) {
  if (import.meta.env?.MODE !== 'offline') return path
  if (resources.has(path)) return resources.get(path)
  const data = document.getElementById(path)
  if (!data) throw new Error('Missing embedded resource ' + path)
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(data.textContent)
    : Uint8Array.from(atob(data.textContent), (c) => c.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: data.type }))
  resources.set(path, url)
  data.remove()
  return url
}
