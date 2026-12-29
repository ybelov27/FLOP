// Keep the recorded rival and the live rig in the same pose. Tucking into
// the launch exposes the narrow back. A quarter turn in the air shows the
// broad flank, even when the camera is directly behind a straight jump.
export const restingYaw = -1.05
export function targetYaw(g) {
  if (g.stand >= 0) return (g.holding || Math.abs(g.aim) > 0.01 ? 0 : restingYaw) - g.aim
  const heading = -Math.atan2(g.vx, g.vs)
  const phase = Math.min(1, g.flight * 3.9)
  const turn = phase * phase * (3 - 2 * phase)
  const flank = restingYaw - 0.27 * Math.cos((g.flight - 0.47) * 6)
  return heading + (flank - 0.44 * heading) * turn
}

// Roll the broad side into the key light, then tuck for a midair flick.
// Use simulation time so recordings stay in sync through pause and photos.
export function flightRoll(g, skin) {
  return 0.11 * Math.sin(g.t * 16) + (skin === 1 || g.boosted ? 0 : 0.42)
}
