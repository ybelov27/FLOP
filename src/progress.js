import { chapters, route } from './story.js'
import { restore } from './sim.js'

const routes = chapters.map((_, i) => route(i))
const numeric = (value, fallback = 0, max = Number.MAX_SAFE_INTEGER) =>
  Number.isFinite(value) && value >= 0 && value <= max ? value : fallback
const choose = (value, options, fallback) => (options.includes(value) ? value : fallback)
const bool = (value, fallback) => (typeof value === 'boolean' ? value : !!fallback)
function ids(list, chapter, kind) {
  const set = new Set(Array.isArray(list) ? list : [])
  return routes[chapter].filter((p) => p.event === kind && set.has(p.i)).map((p) => p.i)
}
function runState(r, i) {
  if (!r || !Number.isInteger(r.checkpoint) || !(r.checkpoint === 0 || routes[i][r.checkpoint]?.save))
    return null
  const entry = {
    tokens: ids(r.tokens, i, 'gold'),
    broken: ids(r.broken, i, 'crash'),
    checkpoint: r.checkpoint,
    t: numeric(r.t),
  }
  for (const key of ['jumps', 'falls', 'damage', 'bestCombo']) entry[key] = Math.floor(numeric(r[key]))
  entry.furthest = Math.max(r.checkpoint, Math.floor(numeric(r.furthest, 0, routes[i].length - 1)))
  return entry
}

// Validate the storage boundary. Older saves only contain per-chapter bests.
// Their previous medal counts are a floor until the player collects new IDs.
export function readSave(text, touch = false, reduced = false) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {}
  if (!raw || typeof raw !== 'object') raw = {}
  const data = {
    unlocked: choose(raw.unlocked, [0, 1, 2, 3], 0),
    current: choose(raw.current, [0, 1, 2], null),
    records: chapters.map((_, i) => {
      const r = raw.records?.[i]
      if (!r || !numeric(r.time)) return null
      return { time: r.time, gold: Math.floor(numeric(r.gold, 0, 3)) }
    }),
    medals: chapters.map((_, i) => ids(raw.medals?.[i], i, 'gold')),
    runs: chapters.map((_, i) => runState(raw.runs?.[i], i)),
    sound: bool(raw.sound, true),
    music: numeric(raw.music, 0.78, 1),
    effects: numeric(raw.effects, 0.85, 1),
    quality: choose(raw.quality, ['high', 'balanced', 'eco', 'native'], touch ? 'balanced' : 'high'),
    stats: bool(raw.stats, false),
    assist: bool(raw.assist, touch),
    reduced: bool(raw.reduced, reduced),
    skin: choose(raw.skin, [0, 1, 2], 0),
  }
  if (medalCount(data) < [0, 3, 9][data.skin]) data.skin = 0
  return data
}
export const goldIn = (data, i) => Math.max(data.medals[i].length, data.records[i]?.gold ?? 0)
export const medalCount = (data) => chapters.reduce((n, _, i) => n + goldIn(data, i), 0)

export function nextChapter(data) {
  const i = data.current
  return i !== null && i <= data.unlocked && data.runs[i] ? i : data.unlocked % chapters.length
}

export function bank(data, g) {
  const i = g.chapter
  data.medals[i] = ids([...data.medals[i], ...g.tokens], i, 'gold')
  if (data.records[i]) data.records[i].gold = goldIn(data, i)
}
export function capture(data, g) {
  if (g.won || (!g.jumps && !g.checkpoint)) return
  bank(data, g)
  data.current = g.chapter
  data.runs[g.chapter] = runState({ ...g, tokens: [...g.tokens], broken: [...g.broken] }, g.chapter)
}
export function saveLabel(data, i) {
  const p = data.runs[i]
  if (!p) return ''
  return p.checkpoint ? 'Sink ' + routes[i].filter((q) => q.save && q.i <= p.checkpoint).length : 'Start'
}
export function resume(data, g) {
  const entry = data.runs[g.chapter]
  if (!entry) return false
  Object.assign(g, entry, { tokens: new Set(entry.tokens), broken: new Set(entry.broken) })
  restore(g)
  return true
}
export function finish(data, g) {
  bank(data, g)
  const i = g.chapter,
    r = data.records[i]
  data.records[i] = { time: Math.min(g.t, r?.time ?? Infinity), gold: goldIn(data, i) }
  data.unlocked = Math.max(data.unlocked, i + 1)
  data.runs[i] = null
  data.current = null
}
