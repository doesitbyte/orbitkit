import { Kind } from '../sim/bodies'

/** How many bodies can cast shadows in one frame (a fixed-size shader uniform array). */
export const MAX_CASTERS = 32

/**
 * Choose which bodies cast shadows this frame: the non-star bodies that look biggest from the
 * camera. A moon close enough to shadow a planet you're looking at is near that planet, so it
 * looks big too and makes the cut even when it's just off-screen.
 *
 * Writes indices into `out` and returns how many were chosen.
 */
export function pickCasters(
  n: number,
  kind: ArrayLike<number>,
  renderPos: ArrayLike<number>,
  drawR: ArrayLike<number>,
  cam: { x: number; y: number; z: number },
  out: Int32Array,
): number {
  const max = Math.min(out.length, MAX_CASTERS)
  const score = new Float64Array(max).fill(-1)
  let count = 0
  for (let i = 0; i < n; i++) {
    if (kind[i] === Kind.Star) continue
    const dx = renderPos[i * 3] - cam.x
    const dy = renderPos[i * 3 + 1] - cam.y
    const dz = renderPos[i * 3 + 2] - cam.z
    const s = drawR[i] / Math.max(1e-12, Math.sqrt(dx * dx + dy * dy + dz * dz))
    if (count < max) {
      out[count] = i
      score[count] = s
      count++
      continue
    }
    // Replace the smallest score if this one is bigger (n · max is tiny: ≤ 32k compares).
    let minK = 0
    for (let k = 1; k < max; k++) if (score[k] < score[minK]) minK = k
    if (s > score[minK]) {
      out[minK] = i
      score[minK] = s
    }
  }
  return count
}
