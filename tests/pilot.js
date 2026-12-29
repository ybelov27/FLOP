// Replay planner for the browser smoke test. Uses the same constrained
// aim, timed holds and releases as a player, with no position changes.
import { game, hold, tick, predict, release, px } from '../src/sim.js'
const advance = (g, frames) => {
  for (let n = 0; n < frames * 6; n++) tick(g)
}
export function plan(chapter) {
  let g = game(chapter)
  const shots = []
  for (const pad of g.pads.slice(1)) {
    let best = null
    for (let wait = 0; wait <= 39; wait += 3) {
      const charged = structuredClone(g)
      advance(charged, wait)
      hold(charged)
      for (let duration = 1; duration <= 20; duration++) {
        advance(charged, 1)
        const aim = Math.atan2(px(pad, charged.t + 0.96) - charged.x, pad.s - charged.s)
        for (let stop = -4; stop <= 4; stop++) {
          const angle = Math.round((aim + stop * 0.046) * 156) / 156
          charged.aim = angle
          const pred = predict(charged)
          if (!pred.safe || pred.pad.i !== pad.i) continue
          const [x, , s] = pred.at(pred.end)
          const d = Math.hypot(x - px(pad, charged.t + pred.end), s - pad.s)
          const score = d + 0.008 * wait
          if (!best || score < best.score)
            best = { wait, duration, angle, flight: Math.ceil(pred.end / 0.05) + 2, score }
        }
      }
      if (best?.score < 0.29) break
    }
    if (!best) throw new Error('No path at ' + pad.i)
    const { wait, duration, angle, flight } = best
    advance(g, wait)
    hold(g)
    g.aim = angle
    advance(g, duration)
    release(g)
    advance(g, flight)
    if (g.stand !== pad.i) throw new Error('Wrong pad at ' + pad.i)
    shots.push(best)
    g.events.length = 0
  }
  if (!g.won || g.tokens.size !== 3) throw new Error('Incomplete run')
  return shots
}
