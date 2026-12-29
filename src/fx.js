import * as T from 'three'
import { predict, power, px, onPad } from './sim.js'

function spriteTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const ramp = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [k, a] of [
    [0, 1],
    [0.27, 0.78],
    [0.62, 0.29],
    [1, 0],
  ])
    ramp.addColorStop(k, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = ramp
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}
export function effects(scene) {
  const drop = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.13,
      metalness: 0.21,
      emissive: 0x334650,
    }),
    220,
  )
  drop.frustumCulled = false
  const tmp = new T.Object3D(),
    col = new T.Color(),
    particles = []
  drop.count = 0
  scene.add(drop)
  function burst(x, y, z, type = 'water', n = 24) {
    const palette = {
      water: [0xa6cad5, 0xe3ffff, 0xbcdae8],
      smash: [0xffffff, 0x1887ae, 0xffecd1],
      gold: [0xff9814, 0xffed4e, 0xfffec2],
      hit: [0xff3c24, 0xff9c23],
      confetti: [0xfc4223, 0x00e5b1, 0xffd63c, 0x51bfff, 0xfa86ce],
    }[type]
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283,
        speed = 1 + Math.random() * 4
      particles.push({
        x,
        y,
        z,
        vx: Math.cos(a) * speed,
        vz: Math.sin(a) * speed,
        vy: Math.random() * 6 + 2,
        life: Math.random() * 0.52 + 0.25 + (type === 'confetti' ? 0.82 : 0),
        size: 0.023 + Math.random() * (type === 'smash' ? 0.16 : 0.068),
        color: palette[i % palette.length],
        type,
      })
    }
    if (particles.length > 220) particles.splice(0, particles.length - 220)
  }
  const dust = new T.BufferGeometry(),
    pos = []
  for (let i = 0; i < 1250; i++)
    pos.push(Math.random() * 21 - 10.5, Math.random() * 12 - 3, Math.random() * -47 + 6)
  dust.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  const texture = spriteTexture()
  const motes = new T.Points(
    dust,
    new T.PointsMaterial({
      color: 0xffefa6,
      size: 0.066,
      map: texture,
      opacity: 0.78,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  )
  scene.add(motes)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ transparent: true, map: texture, color: 0x261818, depthWrite: false }),
  )
  shadow.rotation.x = -Math.PI * 0.5
  scene.add(shadow)
  const guide = new T.InstancedMesh(
    new T.SphereGeometry(1, 10, 8),
    new T.MeshBasicMaterial({
      color: new T.Color(1.6, 1.55, 1.12),
      depthTest: false,
      transparent: true,
      opacity: 0.96,
    }),
    24,
  )
  guide.frustumCulled = false
  guide.renderOrder = 10
  scene.add(guide)
  const target = new T.Group()
  for (const r of [0.53, 0.66]) {
    const m = new T.Mesh(
      new T.RingGeometry(r - 0.066, r, 54),
      new T.MeshBasicMaterial({
        transparent: true,
        opacity: r < 0.6 ? 1 : 0.52,
        depthTest: false,
        side: T.DoubleSide,
      }),
    )
    m.rotation.x = -Math.PI * 0.5
    m.renderOrder = 9
    target.add(m)
  }
  scene.add(target)
  function update(g, t, dt, play, angle) {
    let idx = 0
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]
      p.life -= dt
      if (p.life < 0) {
        particles.splice(i, 1)
        continue
      }
      p.vy -= dt * (p.type === 'confetti' ? 8 : 18)
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      const r = p.size * Math.min(1, p.life * 5) * (p.type === 'water' ? 0.44 : 1)
      tmp.position.set(p.x, p.y, p.z)
      tmp.rotation.set(t * 9, i, t * 14)
      tmp.scale.set(r, p.type === 'water' ? r * 1.7 : r, p.type === 'water' ? r : r * 0.16)
      tmp.updateMatrix()
      drop.setMatrixAt(idx, tmp.matrix)
      drop.setColorAt(idx++, col.set(p.color))
    }
    drop.count = idx
    drop.instanceMatrix.needsUpdate = true
    if (drop.instanceColor) drop.instanceColor.needsUpdate = true
    motes.position.set(Math.sin(t * 0.3) * 0.6, 0.45 * Math.sin(t * 0.47), -g.s + Math.cos(t * 0.5) * 0.28)
    const pad = g.pads.find((p) => onPad(p, g.x, g.s, g.t))
    const h = pad ? pad.y : -3.45
    const lift = Math.max(0, g.y - h)
    shadow.visible = g.y > h - 0.1 && !g.respawn
    shadow.position.set(g.x, h + (pad?.save ? 0.085 : 0.027), -g.s)
    shadow.rotation.z = angle
    shadow.scale.set(1.16 + lift * 0.27, 2.75 + lift * 0.19, 1)
    shadow.material.opacity = 0.86 / (1 + lift * 0.46)
    guide.visible = target.visible = play && g.stand >= 0 && !g.won && g.holding
    if (!guide.visible) return
    const pred = predict(g),
      safe = pred.safe
    const count = 11 + Math.floor(power(g) * 8)
    guide.count = count
    guide.material.color.set(pred.threat ? 0xff8050 : 0xfff8e0).multiplyScalar(1.5)
    for (let i = 0; i < count; i++) {
      const a = (i + 0.65) / count
      const [x, y, s] = pred.at(a * pred.end)
      tmp.position.set(x, y + 0.38, -s)
      tmp.scale.setScalar(0.039 + 0.028 * a)
      tmp.updateMatrix()
      guide.setMatrixAt(i, tmp.matrix)
    }
    guide.instanceMatrix.needsUpdate = true
    const [x, y, s] = pred.at(pred.end)
    target.visible = !!pred.pad
    target.position.set(x, y + 0.093, -s)
    for (const m of target.children) m.material.color.set(safe ? 0x41ffb4 : 0xff502a).multiplyScalar(1.7)
    target.scale.setScalar(1 + 0.05 * Math.sin(t * 10))
  }
  return {
    burst,
    update,
    clear() {
      particles.length = 0
    },
    shadow,
    hideGuide() {
      guide.visible = target.visible = false
    },
  }
}
