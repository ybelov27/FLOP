import { createTape, readTape } from './ghost.js'
import { createPhoto } from './photo.js'
import { makeController } from './controller.js'
import { readSave, capture, resume, finish, medalCount, saveLabel, nextChapter } from './progress.js'
import { prepareAssets, streamDetails } from './assets.js'
import './style.css'
import './compact.css'
import {
  game,
  restore,
  tick,
  hold,
  release,
  step,
  power,
  predict,
  clamp,
  leadAngle,
  guidance,
} from './sim.js'
import { chapters } from './story.js'
import { createStage } from './stage.js'
import { soundtrack } from './audio.js'

const $ = (id) => document.getElementById(id)
const cover = $('cover').querySelector('img')
cover.onerror = () => (cover.hidden = true)
cover.onload = () => (cover.hidden = false)
if (cover.complete && !cover.naturalWidth) cover.hidden = true
const icons = {
  eye: '<path d="M2 12 Q12 -2 22 12 Q12 26 2 12Z"/><circle cx="12" cy="12" r="3"/><path d="M3 3L21 21"/>',
  play: '<path fill="currentColor" d="M5 4Q5 2 7 3L21 11Q23 12 21 13L7 21Q5 22 5 20Z"/>',
  sound: '<path d="M3 9H7L12 5V19L7 15H3Z M16 9Q19 12 16 15 M19 5Q25 12 19 19"/>',
  muted: '<path d="M3 9H7L12 5V19L7 15H3Z M16 9L22 15 M22 9L16 15"/>',
  settings:
    '<path d="M3 6H8M13 6H21M3 12H13M18 12H21M3 18H6M11 18H21"/><circle cx="10" cy="6" r="2.2"/><circle cx="15.5" cy="12" r="2.2"/><circle cx="8.5" cy="18" r="2.2"/>',
  pause: '<path stroke-width="5" d="M8 5V19M16 5V19"/>',
  close: '<path d="M6 6L18 18 M6 18L18 6"/>',
  chapters: '<path d="M2 6L9 3L16 6L22 3V18L16 21L9 18L2 21Z M9 3V18 M16 6V21"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9A3.2 3.2 0 1 1 13 12L12 14 M12 17H12.02"/>',
  reset: '<path d="M4 11A8 8 0 1 1 7 19 M3 4V11H10"/>',
  fish: '<path d="M2 6L7 12Q14 2 22 12Q14 22 7 12L2 18Z M17 11H17.1"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7A4 4 0 0 1 16 7V10"/>',
  check: '<path d="M3 12L9 18L21 5"/>',
  arrow: '<path d="M9 5L16 12L9 19"/>',
}
const icon = (name) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[name] + '</svg>'
const set = (id, html) => {
  if ($(id).innerHTML !== html) $(id).innerHTML = html
}
const show = (id, yes = true) => ($(id).hidden = !yes)
const format = (t) =>
  Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0') + '.' + Math.floor((t * 10) % 10)
const touch = matchMedia('(pointer:coarse)').matches
const key = 'flop-v1'
let serialized
try {
  serialized = localStorage.getItem(key)
} catch {}
const data = readSave(serialized, touch, matchMedia('(prefers-reduced-motion:reduce)').matches)
let hasStorage = true
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(data))
  } catch {
    hasStorage = false
  }
}
function saveRun() {
  if (mode !== 'play' || g.won) return
  capture(data, g)
  save()
}
let race = null,
  recorder = null
const tapeKey = (i) => 'flop-ghost-v1-' + i
function bestRun(i) {
  try {
    const saved = JSON.parse(localStorage.getItem(tapeKey(i)))
    const track = readTape(saved?.track)
    if (track && [0, 1, 2].includes(saved.skin)) return { ...track, skin: saved.skin }
  } catch {}
  return null
}
function saveBest() {
  if (!recorder) return
  const track = recorder.finish(g)
  if (!track || g.t >= (bestRun(g.chapter)?.duration ?? Infinity)) return
  try {
    localStorage.setItem(tapeKey(g.chapter), JSON.stringify({ skin: data.skin, track }))
  } catch {} // A full browser quota should not interrupt the results screen.
}
function freshStart() {
  const i = g.chapter
  data.runs[i] = null
  if (data.current === i) data.current = null
  const rival = race ? bestRun(i) : null
  save()
  setup(i)
  play(rival)
}
const audio = soundtrack(data)
let stage,
  g = game(),
  mode = 'loading',
  panel = '',
  before = '',
  clock = 0,
  elapsed = 0,
  accum = 0,
  pointer = null,
  toast = 0,
  banner = 0,
  medalToast = 0
let last = 0,
  ready = false,
  previousShotTime = 0,
  frames = 0,
  measureStart = 0
let redraw = false,
  aimOffset = 0,
  safeBefore = false
const keys = new Set()
let usingPad = false,
  padHeld = false,
  lastSide = 0
function padActivity(active = true) {
  if (usingPad === active) return
  usingPad = active
  document.body.dataset.input = active ? 'pad' : ''
}
function gameBack() {
  if (panel === 'photo') {
    photo.close()
    return
  }
  if (panel) close()
  else if (mode === 'play') pause()
  else if (mode === 'movie') end()
}
function menuList() {
  if (panel) return [...$('panel').querySelectorAll('button:not(:disabled):not(.close),input')]
  if (mode === 'home') return [...$('mainmenu').querySelectorAll('button'), $('help'), $('audio')]
  if (mode === 'movie') return [$('skip')]
  return []
}
function navigate(dx, dy) {
  if (panel === 'photo') {
    photo.adjust(dx * 0.16, -dy * 0.09)
    return
  }
  const list = menuList()
  if (!list.length) return
  const active = document.activeElement
  if (dx && active?.tagName === 'INPUT') {
    active.value = clamp(Number(active.value) + dx * 5, 0, 100)
    active.dispatchEvent(new Event('input'))
  } else {
    const current = list.indexOf(active)
    const delta = dy || dx
    const idx = current < 0 && ((mode === 'home' && !panel) || delta < 0) ? 0 : current
    list[(idx + delta + list.length) % list.length].focus()
    audio.sound('paper', 0.08, 1.52)
  }
}
const pad = makeController({
  playing: () => mode === 'play' && !panel,
  activity: () => padActivity(),
  confirm: (down) => {
    if (panel === 'photo') {
      if (down) photo.capture()
      return
    }
    if (!down) {
      if (padHeld && mode === 'play' && !panel) release(g, lastSide)
      padHeld = false
      return
    }
    audio.start()
    if (mode === 'play' && !panel) {
      padHeld = true
      charge()
      return
    }
    const list = menuList()
    const item = list.includes(document.activeElement) ? document.activeElement : list[0]
    if (item && item.tagName !== 'INPUT') {
      const oldPanel = panel
      item.click()
      if (oldPanel && oldPanel === panel) $(item.id)?.focus()
    }
  },
  navigate,
  back: gameBack,
  start: () => {
    if (mode === 'home' && !panel) $('start').click()
    else gameBack()
  },
  retry,
  disconnect: () => {
    padActivity(false)
    if (mode === 'play' && !panel) pause()
    cancel()
  },
})
const sum = () => medalCount(data)
const roster = [
  { name: 'Finn', label: 'Finn the salmon', tag: 'Fresh out of patience', at: 0, species: 'Salmon' },
  { name: 'Gordon', label: 'Goldfish Gordon', tag: 'All fins, no brakes', at: 3, species: 'Goldfish' },
  { name: 'Sumi', label: 'Sumi the koi', tag: 'Too fancy for the menu', at: 9, species: 'Koi' },
]
let preview = data.skin
const personalize = (text) =>
  text
    .replaceAll('Finn', roster[data.skin].name)
    .replaceAll('SALMON', roster[data.skin].species.toUpperCase())
function toggleAudio() {
  data.sound = !data.sound
  audio.mix()
  save()
  soundIcon()
  if (panel === 'settings') settings()
}
function soundIcon() {
  set('audio', icon(data.sound ? 'sound' : 'muted'))
  $('audio').setAttribute('aria-label', data.sound ? 'Mute sound' : 'Enable sound')
}
function bind(id, action) {
  $(id).onclick = () => {
    audio.start()
    audio.sound('paper', 0.25, 0.89 + Math.random() * 0.18)
    action()
    $(id)?.blur()
  }
}
const photo = createPhoto({
  draw: (pose, onImage) => stage.photograph(g, data.skin, data.quality, pose, clock, onImage),
  leave: () => {
    redraw = true
    pause()
  },
  click: () => audio.sound('paper', 0.54, 1.43),
})
function openPhoto() {
  if (mode !== 'play') return
  cancel()
  panel = 'photo'
  before = ''
  show('overlay', false)
  document.body.dataset.panel = panel
  audio.quiet(true)
  set(
    'photoHint',
    usingPad
      ? 'D-pad to orbit · A to save'
      : touch
        ? 'Drag to orbit · Pinch to zoom'
        : 'Drag to orbit · Scroll to zoom',
  )
  photo.show(g.stand < 0 ? 0.2 : data.skin === 1 ? 0.61 : 0.99)
}
function buttons() {
  set('photoExit', icon('close'))
  set('photoClean', icon('eye'))
  soundIcon()
  for (const id of ['pause', 'reset', 'tips']) set(id, icon(id === 'tips' ? 'help' : id))
  $('help').insertAdjacentHTML('afterbegin', icon('help'))
  $('skip').insertAdjacentHTML('beforeend', icon('arrow'))
  bind('start', () => intro(nextChapter(data)))
  bind('chapters', levels)
  bind('wardrobe', locker)
  bind('options', settings)
  bind('reset', retry)
  bind('audio', toggleAudio)
  bind('pause', pause)
  bind('help', help)
  bind('tips', help)
  bind('skip', end)
}
function cancel() {
  keys.clear()
  pointer = null
  padHeld = false
  lastSide = 0
  if (g.holding && data.assist) g.aim = 0
  g.holding = false
  g.charge = 0
  safeBefore = false
}
function charge() {
  aimOffset = g.aim
  hold(g)
  if (data.assist && g.holding) g.aim = clamp(leadAngle(g) + aimOffset, -1.48, 1.48)
}
function state(next) {
  cancel()
  mode = next
  elapsed = 0
  accum = 0
  panel = before = ''
  document.body.dataset.skin = data.skin
  document.body.dataset.mode = next
  document.body.dataset.panel = ''
  show('overlay', false)
  for (const id of ['home', 'help', 'collection']) show(id, next === 'home')
  show('tools', next === 'home' || next === 'play')
  show('pause', next === 'play')
  show('hud', next === 'play')
  show('movie', next === 'movie')
  set(
    'start',
    (data.unlocked > 0 && data.unlocked < 3) || data.runs[nextChapter(data)] ? 'Continue' : 'New game',
  )
  set('collection', icon('fish') + '<b>' + String(sum()).padStart(2, '0') + '</b><span>/ 09</span>')
  audio.quiet(next === 'intro')
}
function setup(i) {
  race = recorder = null
  audio.location(i)
  g = game(i)
  stage.reset(g)
  toast = banner = medalToast = 0
  set('message', '')
  set('callout', '')
}
function home() {
  saveRun()
  setup(0)
  state('home')
}
function modal(name, body, closable = true) {
  cancel()
  if (panel === 'pause' && name !== 'pause') before = 'pause'
  panel = name
  show('overlay')
  audio.quiet(true)
  document.body.dataset.panel = name
  $('panel').innerHTML =
    (closable
      ? '<button id="close" aria-label="Close" class="round close">' + icon('close') + '</button>'
      : '') + body
  $('panel').scrollTop = 0
  if (closable) bind('close', close)
}
function close() {
  if (mode === 'intro' || mode === 'end') {
    home()
    return
  }
  if (before === 'pause' && panel !== 'pause') {
    before = ''
    pause()
    return
  }
  panel = before = ''
  document.body.dataset.panel = ''
  show('overlay', false)
  audio.quiet(false)
}
function button(id, label, style = 'secondary') {
  return '<button class="' + style + '" id="' + id + '">' + label + '</button>'
}
function rows(items) {
  return items.map(([a, b]) => '<div class="row"><b>' + a + '</b><span>' + b + '</span></div>').join('')
}
function intro(i) {
  setup(i)
  state('intro')
  const c = chapters[i],
    saved = data.runs[i],
    best = saved ? null : bestRun(i)
  const resumeText = saved
    ? saveLabel(data, i) + ' · ' + format(saved.t) + ' · ' + saved.tokens.length + '/3 medals'
    : personalize(c.ticket)
  modal(
    'intro',
    '<small>Chapter 0' +
      (i + 1) +
      ' &nbsp; / &nbsp; ' +
      c.time +
      '</small><h2>' +
      c.title +
      '</h2><p>' +
      personalize(c.line) +
      '</p><div class="ticket">' +
      resumeText +
      '</div><p>' +
      c.mission +
      '</p><div class="stack">' +
      button('go', (saved ? 'Resume' : 'Begin') + icon('arrow'), 'primary') +
      (saved
        ? button('newRun', 'Restart chapter')
        : best
          ? button('race', 'Race ghost · ' + format(best.duration))
          : '') +
      '</div>',
  )
  bind('go', () => {
    if (saved) resume(data, g)
    play()
  })
  if (saved) bind('newRun', freshStart)
  if (best) bind('race', () => play(best))
}
function play(rival = null) {
  race = rival
  recorder = g.t === 0 ? createTape(data.skin) : null
  state('play')
  show('ghostTimer', !!race)
  if (race) set('ghostTimer', 'Ghost · ' + format(race.duration))
  set('zone', 'Chapter 0' + (g.chapter + 1) + ' &nbsp; / &nbsp; ' + chapters[g.chapter].location)
  set('chapter', chapters[g.chapter].title)
  hud()
}
function retry() {
  if (mode !== 'play') return
  close()
  cancel()
  restore(g)
  g.falls++
  audio.sound('splash', 0.35)
}
function pause() {
  saveRun()
  const msg = !hasStorage
    ? 'Storage unavailable · This session only'
    : g.checkpoint
      ? 'Saved at ' + saveLabel(data, g.chapter)
      : 'Game menu'
  modal(
    'pause',
    '<small>' +
      msg +
      '</small><h2>Paused</h2><div class="stack">' +
      button('resume', 'Resume', 'primary') +
      button('photoMode', 'Photo mode') +
      button('restart', 'Restart chapter') +
      button('controls', 'How to play') +
      button('pauseOptions', 'Settings') +
      button('quit', 'Main menu') +
      '</div>',
  )
  bind('resume', close)
  bind('photoMode', openPhoto)
  bind('restart', freshStart)
  bind('controls', help)
  bind('pauseOptions', settings)
  bind('quit', home)
}
function help() {
  modal(
    'help',
    '<small>Controls</small><h2>How to play</h2><p>Follow the platforms to the sea. Aim for the green landing ring.</p>' +
      rows([
        [
          usingPad ? 'Hold A' : touch ? 'Touch & hold' : 'Hold Space or click',
          'Build jump power. It cycles up and down.',
        ],
        [
          usingPad ? 'Left stick' : touch ? 'Slide sideways' : 'A / D or drag',
          data.assist
            ? 'Aim assist tracks the next platform. Adjust to dodge hazards.'
            : 'Turn while charging. Aim assist is available in Settings.',
        ],
        ['Release', 'Flop! Green means a platform is in reach.'],
        [
          usingPad ? 'A midair' : touch ? 'Tap midair' : 'Space midair',
          'Flick your tail once to save a short jump.',
        ],
        [
          usingPad ? 'Y / Start' : touch ? 'Sink' : 'WASD / arrows',
          usingPad
            ? 'Retry a checkpoint or pause.'
            : touch
              ? 'Save your progress by landing in a sink.'
              : 'Steer in flight. Land in a sink to save.',
        ],
        ['Gold medals', 'Keep each medal you collect, even on a retry. Three unlock a new fish.'],
      ]) +
      '<div class="stack">' +
      button('ok', 'Got it', 'primary') +
      '</div>',
  )
  bind('ok', close)
}
function updateRenderInfo() {
  if (!$('renderInfo')) return
  const { resolution, filter } = $('game').dataset
  $('renderInfo').textContent = filter + '   /   ' + resolution
}
function settings() {
  const choice = (id, label, value) =>
    '<button class="setting" id="' +
    id +
    '"><span>' +
    label +
    '</span><b>' +
    value +
    icon('arrow') +
    '</b></button>'
  const slider = (id, label) =>
    '<label class="setting"><span>' +
    label +
    '</span><input aria-label="' +
    label +
    '" type="range" id="' +
    id +
    '" min="0" max="100" value="' +
    Math.round(data[id] * 100) +
    '"></label>'
  modal(
    'settings',
    '<small>Preferences</small><h2>Settings</h2><div class="stack">' +
      choice(
        'quality',
        'Rendering',
        { native: 'Native', high: 'Cinematic', balanced: 'Balanced', eco: 'Performance' }[data.quality],
      ) +
      '<div id="renderInfo"></div>' +
      choice('stats', 'FPS counter', data.stats ? 'On' : 'Off') +
      choice('assist', 'Aim assist', data.assist ? 'On' : 'Off') +
      choice('motion', 'Camera shake', data.reduced ? 'Off' : 'On') +
      choice('soundToggle', 'Master sound', data.sound ? 'On' : 'Off') +
      slider('music', 'Music') +
      slider('effects', 'Sound effects') +
      button('ok', 'Back', 'primary') +
      '</div>',
  )
  updateRenderInfo()
  bind('stats', () => {
    data.stats = !data.stats
    save()
    settings()
  })
  bind('quality', () => {
    data.quality = { high: 'balanced', balanced: 'eco', eco: 'native', native: 'high' }[data.quality]
    stage.resize(data.quality)
    redraw = true
    save()
    settings()
  })
  bind('assist', () => {
    data.assist = !data.assist
    g.aim = 0
    save()
    settings()
  })
  bind('motion', () => {
    data.reduced = !data.reduced
    save()
    settings()
  })
  bind('soundToggle', toggleAudio)
  bind('ok', close)
  for (const id of ['music', 'effects'])
    $(id).oninput = (e) => {
      data[id] = Number(e.target.value) / 100
      audio.mix()
      save()
    }
}
function levels() {
  modal(
    'chapters',
    '<small>Story</small><h2>Chapters</h2><div class="stack">' +
      chapters
        .map((c, i) => {
          const r = data.records[i],
            locked = i > data.unlocked
          const progress = data.runs[i]
            ? 'Resume · ' + saveLabel(data, i) + ' · ' + format(data.runs[i].t)
            : r
              ? format(r.time) + ' · ' + r.gold + '/3 medals'
              : c.location
          return (
            '<button class="choice" id="level' +
            i +
            '" ' +
            (locked ? 'disabled' : '') +
            '><strong>0' +
            (i + 1) +
            '</strong><div>' +
            c.title +
            '<span>' +
            progress +
            '</span></div>' +
            icon(locked ? 'lock' : 'play') +
            '</button>'
          )
        })
        .join('') +
      '</div>',
  )
  chapters.forEach((_, i) => bind('level' + i, () => intro(i)))
}
function locker() {
  preview = data.skin
  modal(
    'locker',
    '<small>' +
      sum() +
      ' / 9 medals</small><h2>Fish locker</h2><div class="stack">' +
      roster
        .map(
          ({ label }, i) =>
            '<button class="choice" id="skin' +
            i +
            '">' +
            icon('fish') +
            '<div>' +
            label +
            '<span></span></div><span class="badge"></span></button>',
        )
        .join('') +
      button('done', 'Back', 'primary') +
      '</div>',
  )
  const select = (i) => {
    preview = i
    if (sum() >= roster[i].at) {
      data.skin = i
      document.body.dataset.skin = i
      save()
    }
    roster.forEach((fish, n) => {
      const btn = $('skin' + n),
        locked = sum() < fish.at
      btn.classList.toggle('selected', n === i)
      btn.setAttribute('aria-pressed', String(n === data.skin))
      btn.querySelector('div span').textContent = locked ? 'Unlock at ' + fish.at + ' medals' : fish.tag
      btn.querySelector('.badge').innerHTML = icon(locked ? 'lock' : n === data.skin ? 'check' : 'arrow')
    })
  }
  select(data.skin)
  roster.forEach((_, i) => bind('skin' + i, () => select(i)))
  bind('done', close)
}
function win() {
  finish(data, g)
  save()
  saveBest()
  if (g.chapter === 0) audio.sound('cart', 0.7)
  if (g.chapter === 1) audio.sound('ferry', 0.72)
  previousShotTime = 0
  state('movie')
  movie()
}
function movie() {
  const final = g.chapter === 2
  const line = final
    ? elapsed < 2
      ? 'At last. The ocean.'
      : elapsed < 4.3
        ? 'Wait. Is that the chef’s hook?'
        : '<b>Finn pulled first.</b>'
    : g.chapter === 0
      ? elapsed < 2.05
        ? 'The chef reported a missing lunch.'
        : 'The cart reported a missing brake.'
      : elapsed < 2.05
        ? 'The last ferry cost one lemon.'
        : 'Fortunately, Finn had stolen two.'
  set('caption', personalize(line))
  const crossed = (t) => previousShotTime < t && elapsed >= t
  if (final && crossed(1.65)) audio.sound('splash', 0.76)
  if (final && crossed(2.32)) audio.sound('reel', 0.44)
  if (final && crossed(5)) audio.sound('splash', 1, 0.69)
  if (g.chapter === 1 && crossed(0.91)) audio.sound('boat', 0.6)
  previousShotTime = elapsed
  if (elapsed > (final ? 7.3 : 4.5)) end()
}
function end() {
  const final = g.chapter === 2,
    c = chapters[g.chapter]
  const result = race
    ? Math.abs(g.t - race.duration) < 0.005
      ? ['Ghost', 'Tie']
      : [
          g.t < race.duration ? 'Beat ghost by' : 'Behind ghost by',
          Math.abs(g.t - race.duration).toFixed(2) + 's',
        ]
    : null
  audio.cut()
  state('end')
  elapsed = 8
  modal(
    'results',
    '<small>' +
      (final ? 'The end · ' + sum() + '/9 medals' : 'Chapter 0' + (g.chapter + 1) + ' complete') +
      '</small><h2>' +
      c.finish +
      '</h2><p>' +
      (final ? personalize(c.outro) : 'Next up, ' + chapters[g.chapter + 1].location + '.') +
      '</p>' +
      rows([
        ['Time', format(g.t) + ' / ' + c.par + 's target'],
        ...(result ? [result] : []),
        ['Medals', g.tokens.size + ' / 3'],
        ['Flops', g.jumps + ' jumps · ' + g.falls + ' retries'],
        ['Broken dishes', '$' + g.damage + ' · On the house'],
      ]) +
      '<div class="stack">' +
      button('next', final ? 'Main menu' : 'Next chapter', 'primary') +
      button('again', 'Play again') +
      '</div>',
    false,
  )
  bind('next', () => (final ? home() : intro(g.chapter + 1)))
  bind('again', freshStart)
}
function say(text, top = false, duration = 1.6) {
  const id = top ? 'message' : 'callout'
  set(id, text)
  if (top) banner = g.t + duration
  else toast = g.t + duration
}
function effects() {
  for (const e of g.events) {
    stage.event(g, e)
    if (usingPad && !data.reduced) pad.rumble(e.type)
    switch (e.type) {
      case 'jump':
        audio.sound(e.spring ? 'spring' : 'air', 0.43, e.spring ? 0.82 : 1.19)
        audio.sound('slap', 0.34, 1.45)
        break
      case 'tail':
        audio.sound('air', 0.68, 0.91)
        say('Tail flick!', false, 0.7)
        break
      case 'hit':
        audio.sound(e.p.event === 'gull' ? 'gull' : 'knife', 0.71, 0.88)
        say('Bonk!')
        break
      case 'land':
        audio.sound(e.p.save ? 'splash' : 'slap', 0.63, 0.89 + Math.random() * 0.21)
        if (e.center && g.combo > 1) {
          const medal = e.p.event === 'gold' && g.t < medalToast
          say(
            (medal ? 'Medal ' + g.tokens.size + ' / 3 · ' : '') + 'Perfect ×' + g.combo,
            false,
            medal ? 1.5 : 0.95,
          )
        }
        if (e.fresh && chapters[g.chapter].remarks[e.p.i]) say(chapters[g.chapter].remarks[e.p.i], true, 2.45)
        break
      case 'save':
        saveRun()
        audio.sound('bell', 0.36, 1.12)
        say('Checkpoint!')
        break
      case 'smash':
        audio.sound('crash', 0.62)
        say('+$' + (125 + e.p.i * 25) + ' damage!')
        break
      case 'token': {
        const previous = sum()
        saveRun()
        const reward = roster.find((r) => previous < r.at && sum() >= r.at)
        if (reward) say(reward.name + ' unlocked in the Fish locker!', true, 3)
        audio.sound('coin', 0.55, 0.96 + 0.06 * g.tokens.size)
        say('Medal ' + g.tokens.size + ' / 3')
        medalToast = toast
        break
      }
      case 'fall':
        audio.sound(g.chapter ? 'splash' : 'slap')
        say(['Wrong way!', 'Still raw.', 'Gravity wins.', 'Call a cod.'][g.falls % 4], false, 0.65)
        break
      case 'restore':
        say('Back in business', true, 1.2)
        break
      case 'win':
        audio.sound('splash', 0.45)
        audio.chirp(370, 1290, 0.44)
        win()
        break
    }
  }
  g.events.length = 0
}
function hud() {
  if (g.t > toast) set('callout', '')
  if (g.t > banner) set('message', '')
  set('timer', format(g.t))
  set('coins', [0, 1, 2].map((i) => (i < g.tokens.size ? '<i class="got"></i>' : '<i></i>')).join(''))
  $('track').firstElementChild.style.width = clamp((g.s / g.pads.at(-1).s) * 100, 0, 100) + '%'
  let tip = ''
  if (usingPad && g.holding) tip = '<b>Left stick</b> Aim &nbsp; · &nbsp; Release <b>A</b> to jump'
  else if (usingPad && g.stand < 0 && !g.boosted && !g.respawn)
    tip = '<b>A</b> Tail flick &nbsp; · &nbsp; <b>Left stick</b> Steer'
  else if (usingPad && g.stand >= 0 && g.furthest < 3)
    tip = 'Hold <b>A</b> to charge &nbsp; · &nbsp; <b>Left stick</b> Aim'
  else if (g.holding)
    tip = touch
      ? 'Slide to aim · <b>Release to flop</b>'
      : '<b>A</b> <b>D</b> or drag to aim &nbsp; · &nbsp; Release to jump'
  else if (g.stand < 0 && !g.boosted && !g.respawn)
    tip = touch ? '<b>Tap</b> for a tail flick' : '<b>Space</b> Tail flick &nbsp; · &nbsp; <b>WASD</b> Steer'
  else if (g.stand >= 0 && g.furthest < 3)
    tip = touch
      ? '<b>Hold anywhere</b> to charge · Slide to aim'
      : 'Hold <b>Space</b> or click to charge &nbsp; · &nbsp; <b>A</b> <b>D</b> Aim'
  else if (g.stand >= 0 && g.pads[g.stand].boost) tip = '<b>Spring launch</b> · Extra distance!'
  set('tutorial', tip)
  show('meter', g.holding)
  show('range', g.holding)
  if (g.holding) {
    const q = power(g),
      pred = predict(g)
    const hit = pred.safe
    if (hit && !safeBefore) audio.chirp(610, 880, 0.072, 0.024)
    safeBefore = hit
    $('meter').firstElementChild.style.width = q * 100 + '%'
    $('meter').firstElementChild.style.background = hit ? '#98e1bb' : '#e6ba81'
    $('range').dataset.guide = hit ? 'good' : pred.threat ? 'danger' : ''
    set('range', guidance(g, pred))
  } else safeBefore = false
}
let graphicsLost = false
function recoverGraphics() {
  // Three restores the GL objects. Rebuild the procedural light probe and
  // redraw the paused frame before handing control back to the player.
  if (!graphicsLost) return
  try {
    stage.rebuildLighting()
    stage.resize(data.quality)
    updateRenderInfo()
    redraw = true
    audio.background(document.hidden)
    show('interface')
    show('reload', false)
    show('splash', false)
    delete document.body.dataset.lost
    graphicsLost = false
  } catch {
    $('status').textContent = 'Could not restore graphics. Reload to continue.'
  }
}
function interruptGraphics(e) {
  e.preventDefault()
  if (graphicsLost) return
  graphicsLost = true
  if (mode === 'play' && !panel) pause()
  else saveRun()
  cancel()
  audio.background(true)
  document.body.dataset.lost = ''
  show('interface', false)
  $('status').textContent = 'Graphics interrupted. Waiting for the browser to recover.'
  show('percent', false)
  show('splash')
  show('reload')
  $('reload').onclick = () => location.reload()
}
function input() {
  $('game').addEventListener('webglcontextlost', interruptGraphics)
  $('game').addEventListener('webglcontextrestored', recoverGraphics)
  window.addEventListener('resize', () => {
    if (graphicsLost) return
    stage.resize(data.quality)
    redraw = true
    updateRenderInfo()
  })
  window.addEventListener('pagehide', saveRun)
  window.addEventListener('blur', () => {
    if (mode === 'play' && !panel) pause()
    cancel()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'play' && !panel) pause()
    audio.background(graphicsLost || document.hidden)
  })
  window.addEventListener('pointerdown', () => padActivity(false))
  window.addEventListener('keydown', (e) => {
    if (graphicsLost) return
    padActivity(false)
    if (panel === 'photo') {
      if (
        e.code === 'Tab' ||
        ((e.code === 'Space' || e.code === 'Enter') && document.activeElement?.closest('#photo'))
      )
        return
      e.preventDefault()
      photo.key(e)
      return
    }
    if (e.repeat) return
    if (e.code === 'KeyV' && mode === 'play' && (!panel || panel === 'pause')) {
      openPhoto()
      return
    }
    if (
      ['ArrowUp', 'ArrowDown'].includes(e.code) &&
      (panel || mode === 'home') &&
      document.activeElement?.tagName !== 'INPUT'
    ) {
      e.preventDefault()
      navigate(0, e.code === 'ArrowUp' ? -1 : 1)
      return
    }
    if (e.code === 'KeyM') {
      toggleAudio()
      return
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      gameBack()
      return
    }
    if ((e.code === 'Space' || e.code === 'Enter') && document.activeElement?.tagName === 'BUTTON') return
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault()
      audio.start()
      if (mode === 'intro') $('go').click()
      else if (mode === 'end') $('next').click()
      else if (mode === 'movie') end()
      else if (!panel && mode === 'home') $('start').click()
      else if (!panel && mode === 'play' && e.code === 'Space') charge()
      return
    }
    if (mode !== 'play' || panel) return
    if (e.code === 'KeyR') retry()
    keys.add(e.code)
  })
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code)
    if (mode === 'play' && !panel && e.code === 'Space') release(g, lastSide)
  })
  const canvas = $('game')
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || mode !== 'play' || panel || pointer) return
    audio.start()
    pointer = { id: e.pointerId, x: e.clientX, aim: g.aim }
    canvas.setPointerCapture(e.pointerId)
    charge()
  }
  canvas.onpointermove = (e) => {
    if (pointer?.id !== e.pointerId || !g.holding) return
    aimOffset = clamp(pointer.aim + (e.clientX - pointer.x) / Math.min(330, innerWidth * 0.33), -1.48, 1.48)
    g.aim = clamp((data.assist ? leadAngle(g) : 0) + aimOffset, -1.48, 1.48)
  }
  canvas.onpointerup = (e) => {
    if (pointer?.id === e.pointerId) {
      pointer = null
      release(g, lastSide)
    }
  }
  canvas.onpointercancel = () => cancel()
  canvas.oncontextmenu = (e) => e.preventDefault()
}
const pressed = (a, b) => Number(keys.has(a) || keys.has(b))
function frame(now) {
  if (graphicsLost) {
    last = now
    requestAnimationFrame(frame)
    return
  }
  const stick = pad.poll()
  show('fps', data.stats === true && mode === 'play' && !panel)
  if (mode === 'play' && !panel) {
    frames++
    if (now - measureStart > 650) {
      set('fps', Math.round((frames * 1000) / (now - measureStart)) + ' FPS')
      frames = 0
      measureStart = now
    }
  } else {
    frames = 0
    measureStart = now
  }
  const dt = Math.min(0.074, Math.max(0, (now - last) / 1000))
  last = now
  if (!panel || mode === 'home' || mode === 'intro') {
    clock += dt
    elapsed += dt
    if (mode === 'play') {
      accum += dt
      const x = clamp(stick.x + pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft'), -1, 1)
      const y = clamp(stick.y + pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown'), -1, 1)
      lastSide = x
      const time = g.t
      while (accum >= step) {
        tick(g, x, y)
        recorder?.sample(g)
        if (data.assist && g.holding) {
          aimOffset = clamp(aimOffset + x * 1.6 * step, -1.48, 1.48)
          g.aim = clamp(leadAngle(g) + aimOffset, -1.48, 1.48)
        }
        accum -= step
      }
      for (const p of g.pads) {
        const distance = p.s - g.s
        if (distance > 16 || distance < 1 || p.i <= g.furthest) continue
        const rate = p.event === 'knife' ? 3.8 : p.event === 'gull' ? 1.25 : 0
        if (rate && Math.floor((time * rate) / 6.283 + 0.65) !== Math.floor((g.t * rate) / 6.283 + 0.65)) {
          audio.sound(
            p.event === 'knife' ? 'knife' : 'gull',
            0.34 * (1 - distance / 16),
            0.96 + Math.random() * 0.08,
            (p.x - g.x) / 6,
          )
        }
      }
      effects()
      hud()
    } else if (mode === 'movie') movie()
  }
  if (panel === 'photo') photo.render(redraw)
  else if (
    (mode !== 'home' || data.skin !== 0 || !cover.naturalWidth || panel === 'locker') &&
    (redraw || !panel || mode === 'home' || mode === 'intro' || mode === 'end')
  ) {
    stage.update(
      g,
      clock,
      panel && mode === 'play' ? 0 : dt,
      panel === 'locker' ? 'locker' : mode,
      elapsed,
      panel === 'locker' ? preview : data.skin,
      data.reduced,
      mode === 'play' && race ? { skin: race.skin, pose: race.at(g.t) } : null,
    )
  }
  redraw = false
  if (!ready) {
    show('splash', false)
    ready = true
  }
  requestAnimationFrame(frame)
}
async function boot() {
  // Type is cosmetic. Neither a late font nor a failed download should
  // delay the first frame or block the playable 3D menu.
  void document.fonts.load('32px "Anton"').catch(() => {})
  await prepareAssets((ratio) => {
    const value = Math.floor(ratio * 90) + '%'
    $('progress').style.width = value
    $('percent').textContent = value
  })
  stage = await createStage($('game'), data.quality)
  // Warm the shadow, bloom, reconstruction and guide programs before the
  // first click. Yield between draws so the loader can still paint.
  const yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0))
  $('status').textContent = 'Preparing kitchen'
  const demo = game()
  stage.reset(demo)
  await stage.prepare()
  stage.update(demo, 0, 1 / 60, 'intro', 0, 0, true)
  $('progress').style.width = $('percent').textContent = '96%'
  await yieldFrame()
  demo.holding = true
  demo.charge = 0.55
  stage.update(demo, 0, 1 / 60, 'play', 0, 0, true)
  $('progress').style.width = $('percent').textContent = '100%'
  await yieldFrame()
  buttons()
  input()
  home()
  show('interface')
  streamDetails()
  requestAnimationFrame(frame)
}
boot().catch((err) => {
  console.error(err)
  $('status').textContent = /WebGL|context/i.test(err.message)
    ? 'This game needs WebGL 2. Check hardware acceleration in your browser.'
    : 'Could not load the game. Check your connection and try again.'
  show('percent', false)
  show('reload')
  $('reload').onclick = () => location.reload()
})
