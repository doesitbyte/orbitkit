import * as THREE from 'three'
import { world } from '../engine'
import { frameState } from './frameState'

const v = new THREE.Vector3()
const TIE_PX = 4

/**
 * Pick the body under a screen point. Uses projected positions rather than raycasting so tiny
 * bodies stay clickable: anything within its drawn radius plus a few pixels counts. Among hits
 * whose edges are within a few pixels of each other, the heaviest wins (a planet over its moons
 * when they're drawn on top of each other).
 */
export function pickBody(x: number, y: number, camera: THREE.Camera, slopPx = 10): number | null {
  let best = -1
  let bestScore = Infinity
  for (let i = 0; i < world.count; i++) {
    v.set(frameState.renderPos[i * 3], frameState.renderPos[i * 3 + 1], frameState.renderPos[i * 3 + 2])
    const dist = v.distanceTo(camera.position)
    v.project(camera)
    if (v.z >= 1) continue
    const sx = (v.x * 0.5 + 0.5) * frameState.viewportW
    const sy = (-v.y * 0.5 + 0.5) * frameState.viewportH
    const rPx = frameState.drawR[i] / (frameState.unitsPerPixel * dist)
    const d = Math.hypot(sx - x, sy - y)
    if (d > rPx + slopPx) continue
    const score = Math.max(0, d - rPx)
    const tie = Math.abs(score - bestScore) < TIE_PX
    if ((tie && world.mass[i] > world.mass[best]) || (!tie && score < bestScore)) {
      bestScore = score
      best = i
    }
  }
  return best >= 0 ? world.ids[best] : null
}
