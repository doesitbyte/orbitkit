import { describe, expect, it } from 'vitest'
import { presetById } from '../presets'
import { Kind } from './bodies'
import { G } from './constants'
import {
  circularVelocity,
  computeHierarchy,
  dominantBodyAt,
  elementsFrom,
  len,
  stateFromElements,
  sub,
} from './orbit'
import { World } from './world'

describe('orbital elements', () => {
  it('round-trips elements through a state vector', () => {
    const mu = G
    const s = stateFromElements(mu, 2, 0.3, 10, 40, 70, 123)
    const el = elementsFrom(s.pos, s.vel, mu)
    expect(el.a).toBeCloseTo(2, 10)
    expect(el.e).toBeCloseTo(0.3, 10)
    expect((el.inclination * 180) / Math.PI).toBeCloseTo(10, 8)
    expect(el.bound).toBe(true)
  })

  it('flags escape trajectories as unbound', () => {
    const el = elementsFrom([1, 0, 0], [0, 0, -Math.sqrt(3 * G)], G)
    expect(el.bound).toBe(false)
    expect(el.period).toBe(Infinity)
  })
})

describe('hierarchy', () => {
  const w = new World()
  w.load(presetById('solar')!.build())
  const h = computeHierarchy(w)
  const idx = (n: string) => w.names.indexOf(n)

  it('puts planets under the Sun and moons under their planets', () => {
    expect(h.parent[idx('Sun')]).toBe(-1)
    expect(h.parent[idx('Earth')]).toBe(idx('Sun'))
    expect(h.parent[idx('Jupiter')]).toBe(idx('Sun'))
    expect(h.parent[idx('Moon')]).toBe(idx('Earth'))
    expect(h.parent[idx('Io')]).toBe(idx('Jupiter'))
    expect(h.parent[idx('Titan')]).toBe(idx('Saturn'))
  })

  it('picks the dominant body at a point by Hill sphere, not distance', () => {
    const earth = idx('Earth')
    const e = [w.pos[earth * 3], w.pos[earth * 3 + 1], w.pos[earth * 3 + 2]] as [number, number, number]
    expect(dominantBodyAt(w, [e[0] + 0.003, e[1], e[2]], h)).toBe(earth)
    expect(dominantBodyAt(w, [e[0] + 0.3, e[1], e[2]], h)).toBe(idx('Sun'))
  })
})

describe('circular velocity', () => {
  it('produces a stable circular orbit', () => {
    const w = new World()
    w.add({ name: 'Sun', kind: Kind.Star, mass: 1, radius: 0.005, color: [1, 1, 1], pos: [0, 0, 0], vel: [0, 0, 0] })
    const v = circularVelocity(w, 0, [0, 0, 2], [0, 1, 0])
    w.add({ name: 'P', kind: Kind.Planet, mass: 0, radius: 1e-5, color: [1, 1, 1], pos: [0, 0, 2], vel: v })
    w.advance(500)
    const r = len(sub([w.pos[3], w.pos[4], w.pos[5]], [w.pos[0], w.pos[1], w.pos[2]]))
    expect(Math.abs(r - 2)).toBeLessThan(1e-3)
  })
})
