import { describe, expect, it } from 'vitest'
import { Kind } from './bodies'
import { G } from './constants'
import { Ghost, predictPath } from './predict'
import { World } from './world'

function sunOnly() {
  const w = new World()
  w.add({ name: 'Sun', kind: Kind.Star, mass: 1, radius: 0.00465, color: [1, 1, 1], pos: [0, 0, 0], vel: [0, 0, 0] })
  return w
}

describe('prediction', () => {
  it('traces a closed circular orbit', () => {
    const w = sunOnly()
    const period = 2 * Math.PI * Math.sqrt(1 / G)
    const ghost = new Ghost(w, period * 1.2, 400, 0)
    ghost.extend(Infinity)
    expect(ghost.complete).toBe(true)
    const p = predictPath(ghost, [1, 0, 0], [0, 0, -Math.sqrt(G)], 0, period)
    expect(p.hit).toBe(-1)
    const last = p.count - 1
    const dx = p.points[last * 3] - 1
    const dz = p.points[last * 3 + 2]
    expect(Math.hypot(dx, dz)).toBeLessThan(0.01)
  })

  it('reports a collision with the body it falls into', () => {
    const w = sunOnly()
    const ghost = new Ghost(w, 200, 400, 0)
    ghost.extend(Infinity)
    const p = predictPath(ghost, [1, 0, 0], [0, 0, 0], 0, 200)
    expect(p.hit).toBe(0)
  })

  it('builds incrementally within a budget', () => {
    const w = sunOnly()
    w.add({ name: 'P', kind: Kind.Planet, mass: 3e-6, radius: 4e-5, color: [1, 1, 1], pos: [1, 0, 0], vel: [0, 0, -Math.sqrt(G)] })
    const ghost = new Ghost(w, 365, 1000, 0)
    ghost.extend(10)
    expect(ghost.complete).toBe(false)
    expect(ghost.steps).toBeGreaterThan(1)
  })
})
