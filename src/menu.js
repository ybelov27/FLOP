// The UI only receives validated save values and the game's own script.
import { icon } from './icons.js'
import { chapters } from './story.js'
import { goldIn, saveLabel } from './progress.js'

export const format = (t) =>
  Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0') + '.' + Math.floor((t * 10) % 10)
const number = (value) => String(value).padStart(2, '0')

export function action(label, art) {
  return `${icon(art)}<span>${label}</span>${icon('arrow')}`
}
function button(id, label, art, primary = false) {
  return `<button id="${id}" class="action${primary ? ' primary' : ''}">${action(label, art)}</button>`
}
function heading(title, eyebrow = '') {
  const line = eyebrow ? `<small class="eyebrow">${eyebrow}</small>` : ''
  return `${line}<h2 id="menuTitle">${title}</h2>`
}
export function medals(total) {
  return `<i class="medal"></i><b>${number(total)}</b><span>/</span>09`
}
export function coins(total) {
  return [0, 1, 2].map((i) => (i < total ? '<i class="got"></i>' : '<i></i>')).join('')
}
function medalRow(total) {
  return `<span class="coins" role="img" aria-label="${total} of 3 medals">${coins(total)}</span>`
}
export function briefing(c, i, line, save, best) {
  const chapter = `Chapter ${number(i + 1)} <i></i> ${c.location} <i></i> ${c.time}`
  const [order, stamp] = c.ticket.split(/\s+\/\s+/)
  const detail = save
    ? `<div class="saved">${icon('checkpoint')}${save}</div>`
    : `<div class="ticket">${order} <strong>${stamp}</strong></div>`
  const extra = save
    ? button('newRun', 'Restart chapter', 'reset')
    : best
      ? button('race', `Race ghost <em>${format(best.duration)}</em>`, 'ghost')
      : ''
  return `<div class="briefing">
    ${heading(c.title, chapter)}
    <p>${line}</p>
    ${detail}
    <div class="mission">${icon('aim')}${c.mission}</div>
    <div class="stack">${button('go', save ? 'Resume' : 'Begin', 'play', true)}${extra}</div>
  </div>`
}

export function pauseMenu(c, msg, time) {
  return `<div class="pause-menu">
    ${heading('Paused', c.location + ' <i></i> ' + format(time))}
    <div class="stack">
      ${button('resume', 'Resume', 'play', true)}
      ${button('photoMode', 'Photo mode', 'camera')}
      ${button('restart', 'Restart chapter', 'reset')}
      ${button('controls', 'How to play', 'gamepad')}
      ${button('pauseOptions', 'Settings', 'gear')}
      ${button('quit', 'Main menu', 'home')}
    </div>
    ${msg ? `<div class="saved">${icon('checkpoint')}${msg}</div>` : ''}
  </div>`
}

export function chart(data) {
  const cards = chapters.map((c, i) => {
    const record = data.records[i],
      locked = i > data.unlocked
    const status = locked
      ? 'Finish chapter ' + number(i)
      : data.runs[i]
        ? 'Resume at ' + saveLabel(data, i)
        : record
          ? 'Best ' + format(record.time)
          : 'Play chapter'
    const image = locked ? 'lock' : data.runs[i] ? 'checkpoint' : record ? 'time' : 'play'
    return `<button class="destination" id="level${i}" ${locked ? 'disabled' : ''}>
      <span class="landscape"></span><span class="index">${number(i + 1)}</span>
      <span class="details">
        <small>${icon('location')}${c.location}</small>
        <strong>${c.title}</strong>
        <span class="chapter-status">${icon(image)}${status}${locked ? '' : medalRow(goldIn(data, i))}</span>
      </span>
    </button>`
  })
  return `<div class="atlas">${heading('Chapter select')}<div class="destinations">${cards.join('')}</div></div>`
}

export function wardrobe(roster, total) {
  const entries = roster.map(
    ({ label }, i) => `<button class="specimen" id="skin${i}">
      <i class="portrait"></i><div>${label}<span></span></div><span class="badge"></span>
    </button>`,
  )
  return `<div class="locker">
      ${heading('Fish locker')}
      <div class="locker-total">${medals(total)}<small>Medals</small></div>
      <div class="fish-list">${entries.join('')}</div>
      ${button('done', 'Back', 'previous')}
    </div>
    <div class="fish-caption" aria-live="polite"></div>`
}

export function instructions(device, assist, total) {
  const medalHint =
    total >= 9
      ? 'All nine medals collected. Try a ghost race.'
      : total >= 3
        ? 'Collect all nine medals to unlock Sumi.'
        : 'Collect three medals to unlock Gordon.'
  const pad = device === 'pad',
    touch = device === 'touch'
  const keys = (value) => `<kbd>${value}</kbd>`
  const steps = [
    [
      pad ? keys('A') : touch ? 'Hold' : keys('Space') + ' or click',
      'Charge',
      'Hold to build power. Watch the arc.',
    ],
    [
      pad ? 'Left stick' : touch ? 'Slide' : keys('A') + keys('D') + ' or drag',
      'Aim',
      assist ? 'Adjust the assisted aim to dodge hazards.' : 'Turn until the landing ring turns green.',
    ],
    ['Release', 'Flop', 'Let go on green to make the jump.'],
    [pad ? keys('A') : touch ? 'Tap' : keys('Space'), 'Tail flick', 'Get one extra push in midair.'],
    [pad ? keys('Y') : touch ? icon('reset') : keys('R'), 'Retry', 'Land in a sink to set a checkpoint.'],
  ]
  if (!touch)
    steps.splice(4, 0, [pad ? 'Left stick' : keys('WASD'), 'Steer', 'Correct your course in flight.'])
  const guide = steps.map(
    ([input, title, tip]) =>
      `<div class="step"><span>${input}</span><div><b>${title}</b><p>${tip}</p></div></div>`,
  )
  return `<div class="manual">
    ${heading('How to play')}
    <div class="steps">${guide.join('')}</div>
    <div class="learn"><i class="medal"></i>${medalHint}</div>
    ${button('ok', 'Got it', 'check', true)}
  </div>`
}

export const qualities = { native: 'Native', high: 'Cinematic', balanced: 'Balanced', eco: 'Performance' }
export function preferences() {
  const toggle = (id, label) =>
    `<button class="setting toggle" id="${id}"><span>${label}</span><b></b><i></i></button>`
  const slider = (id, label) => `<label class="setting volume">
      <span>${label}</span><input aria-label="${label}" type="range" id="${id}" min="0" max="100"><output for="${id}"></output>
    </label>`
  return `<div class="settings">
    ${heading('Settings')}
    <div class="settings-list">
      <button class="setting" id="quality">
        <span>Rendering<small id="renderInfo"></small></span>
        <b>${icon('next')}<em></em>${icon('next')}</b>
      </button>
      ${toggle('stats', 'FPS counter')}
      ${toggle('assist', 'Aim assist')}
      ${toggle('motion', 'Camera shake')}
      ${toggle('soundToggle', 'Master sound')}
      ${slider('music', 'Music')}
      ${slider('effects', 'Sound effects')}
    </div>
    ${button('ok', 'Back', 'previous')}
  </div>`
}

export function receipt(g, c, subtitle, line, result, personalBest) {
  const time = personalBest ? 'Time <em>New best</em>' : 'Time'
  const summary = [
    [time, format(g.t)],
    ['Target', c.par + 's'],
    ...(result ? [result] : []),
    ['Flops', g.jumps],
    ['Retries', g.falls],
    ['Broken dishes', '$' + g.damage],
  ]
  const items = summary.map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`)
  const final = g.chapter === chapters.length - 1
  return `<div class="outcome">
    <div>${heading(c.finish, subtitle)}<p>${line}</p></div>
    <div class="check"><div class="bill">
      <div class="restaurant">${icon('fish')}Fin &amp; Son</div>
      <small>Ticket ${number(g.chapter + 1)} &nbsp; / &nbsp; ${c.time}</small>
      <div class="items">${items.join('')}</div>
      <div class="payout">${medalRow(g.tokens.size)}<strong>On the house</strong></div>
    </div></div>
    <div class="stack">
      ${button('next', final ? 'Main menu' : 'Next chapter', final ? 'home' : 'play', true)}
      ${button('again', 'Play again', 'reset')}
    </div>
  </div>`
}
