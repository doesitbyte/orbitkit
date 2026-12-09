import { describe, expect, it } from 'vitest'
import { Kind } from './bodies'
import { TRAIL_LEN, TrailStore } from './trails'
import { World } from './world'

describe('TrailStore', () => {
  const make = () => {
    const w = new World()
    w.add({ name: 'A', kind: Kind.Asteroid, mass: 0, radius: 1e-6, color: [1, 1, 1], pos: [0, 0, 0], vel: [1, 0, 0] })
    return w
  }

  it('samples at the configured interval and wraps around', () => {
    const w = make()
    const trails = new TrailStore()
    trails.defaultInterval = 1
    for (let s = 0; s <= 2 * (TRAIL_LEN + 50); s++) {
      w.time = s * 0.5
      trails.sample(w)
    }
    const tr = trails.tracks.get(w.ids[0])!
    expect(tr.size).toBe(TRAIL_LEN)
    const first = TrailStore.slot(tr, 0)
    const last = TrailStore.slot(tr, TRAIL_LEN - 1)
    expect(tr.t[last] - tr.t[first]).toBeCloseTo(TRAIL_LEN - 1)
  })

  it('interpolates positions between samples', () => {
    const w = make()
    const trails = new TrailStore()
    trails.defaultInterval = 1
    for (let s = 0; s < 10; s++) {
      w.time = s
      w.pos[0] = s * 2
      trails.sample(w)
    }
    const out: [number, number, number] = [0, 0, 0]
    expect(trails.positionAt(w.ids[0], 3.25, out)?.[0]).toBeCloseTo(6.5)
    expect(trails.positionAt(w.ids[0], -1, out)).toBeNull()
  })

  it('prunes tracks of removed bodies', () => {
    const w = make()
    const trails = new TrailStore()
    trails.sample(w)
    w.remove(w.ids[0])
    trails.prune(w)
    expect(trails.tracks.size).toBe(0)
  })
})
