import { MAX_BODIES } from '../sim/constants'

/** Per-frame derived render data shared by all scene components. Written by SimLoop. */
export const frameState = {
  /** Body positions relative to the floating origin (render space, AU). */
  renderPos: new Float64Array(MAX_BODIES * 3),
  /** Radius each body is drawn at (AU). */
  drawR: new Float64Array(MAX_BODIES),
  /** World units per pixel at unit distance from the camera. */
  unitsPerPixel: 1,
  viewportW: 1,
  viewportH: 1,
}

const SUN_R = 0.00465

/** Exaggerate a physical radius: compresses large bodies and inflates small ones. */
export function exaggerated(physR: number, sizeScale: number): number {
  const p = 1 - 0.5 * sizeScale
  const c = ((1 + 14 * sizeScale) * SUN_R) / SUN_R ** p
  return c * physR ** p
}
