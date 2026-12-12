import { describe, expect, it } from 'vitest'
import { Kind } from '../sim/bodies'
import { MAX_CASTERS, pickCasters } from './shadows'

describe('pickCasters', () => {
  const cam = { x: 0, y: 0, z: 0 }

  it('skips stars and keeps everything else when there is room', () => {
    const kind = [Kind.Star, Kind.Planet, Kind.Moon]
    const pos = [10, 0, 0, 5, 0, 0, 6, 0, 0]
    const r = [1, 0.1, 0.05]
    const out = new Int32Array(MAX_CASTERS)
    const count = pickCasters(3, kind, pos, r, cam, out)
    expect(count).toBe(2)
    expect([...out.slice(0, count)].sort()).toEqual([1, 2])
  })

  it('keeps the bodies that look biggest when there are too many', () => {
    const n = MAX_CASTERS + 10
    const kind = new Array(n).fill(Kind.Asteroid)
    const pos: number[] = []
    const r: number[] = []
    for (let i = 0; i < n; i++) {
      pos.push(1 + i, 0, 0) // further away the higher the index
      r.push(0.01)
    }
    const out = new Int32Array(MAX_CASTERS)
    const count = pickCasters(n, kind, pos, r, cam, out)
    expect(count).toBe(MAX_CASTERS)
    expect(Math.max(...out)).toBe(MAX_CASTERS - 1)
  })
})
