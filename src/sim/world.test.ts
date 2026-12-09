import { describe, expect, it } from 'vitest'
import { FIGURE_EIGHT_PERIOD, presetById } from '../presets'
import { type BodyInit, Kind, blackHoleRadius } from './bodies'
import { G } from './constants'
import { computeHierarchy, elementsOf, len, sub } from './orbit'
import { type MergeEvent, World } from './world'

const sun = (over: Partial<BodyInit> = {}): BodyInit => ({
  name: 'Sun',
  kind: Kind.Star,
  mass: 1,
  radius: 0.00465,
  color: [1, 1, 1],
  pos: [0, 0, 0],
  vel: [0, 0, 0],
  ...over,
})

const planet = (over: Partial<BodyInit> = {}): BodyInit => ({
  name: 'Planet',
  kind: Kind.Planet,
  mass: 3e-6,
  radius: 4.26e-5,
  color: [1, 1, 1],
  pos: [1, 0, 0],
  vel: [0, 0, -Math.sqrt(G * (1 + 3e-6))],
  ...over,
})

function twoBody(): World {
  const w = new World()
  w.load([sun(), planet()])
  w.recenter()
  return w
}

describe('World bookkeeping', () => {
  it('keeps ids stable across swap-removal', () => {
    const w = new World()
    const a = w.add(sun({ name: 'A' }))
    const b = w.add(planet({ name: 'B' }))
    const c = w.add(planet({ name: 'C', pos: [2, 0, 0] }))
    expect(w.remove(a)).toBe(true)
    expect(w.count).toBe(2)
    expect(w.get(b)?.name).toBe('B')
    expect(w.get(c)?.name).toBe('C')
    expect(w.get(a)).toBeNull()
  })

  it('refuses to exceed capacity', () => {
    const w = new World(2)
    w.add(sun())
    w.add(planet())
    expect(() => w.add(planet({ pos: [3, 0, 0] }))).toThrow()
  })
})

describe('Integrator', () => {
  it('returns a circular orbit to its start after one period', () => {
    const w = twoBody()
    const start = [w.pos[3], w.pos[4], w.pos[5]] as [number, number, number]
    const period = 2 * Math.PI * Math.sqrt(1 / (G * (1 + 3e-6)))
    w.advance(period)
    const end = [w.pos[3], w.pos[4], w.pos[5]] as [number, number, number]
    expect(len(sub(end, start))).toBeLessThan(1e-3)
  })

  it('conserves energy and momentum over many orbits', () => {
    const w = twoBody()
    w.update(w.ids[1], { vel: [0, 0.002, -0.019] }) // make it eccentric and inclined
    w.recenter()
    const e0 = w.totalEnergy()
    const years = 100
    w.advance(365.25 * years)
    const e1 = w.totalEnergy()
    expect(Math.abs((e1 - e0) / e0)).toBeLessThan(1e-4)
    const p = w.totalMomentum()
    expect(len(p)).toBeLessThan(1e-14)
  })

  it('keeps the solar system bound and stable for decades', () => {
    const w = new World()
    w.load(presetById('solar')!.build())
    const n = w.count
    const e0 = w.totalEnergy()
    w.advance(365.25 * 20)
    expect(w.count).toBe(n) // nothing collided or got absorbed
    expect(Math.abs((w.totalEnergy() - e0) / e0)).toBeLessThan(1e-3)
    // The Moon still orbits Earth.
    const h = computeHierarchy(w)
    const moon = w.names.indexOf('Moon')
    const earth = w.names.indexOf('Earth')
    expect(h.parent[moon]).toBe(earth)
    const el = elementsOf(w, moon, earth)!
    expect(el.bound).toBe(true)
    expect(el.e).toBeLessThan(0.2)
  }, 60_000)

  it('keeps the figure-eight choreography intact for several periods', () => {
    const w = new World()
    const bodies = presetById('figure8')!.build()
    w.load(bodies)
    w.advance(FIGURE_EIGHT_PERIOD * 3)
    for (let i = 0; i < 3; i++) {
      const d = len(sub([w.pos[i * 3], w.pos[i * 3 + 1], w.pos[i * 3 + 2]], bodies[i].pos))
      expect(d).toBeLessThan(0.02)
    }
  })

  it('splits time into several substeps and respects the pair budget', () => {
    const w = twoBody()
    const free = w.advance(30)
    expect(free.substeps).toBeGreaterThan(1)
    expect(free.limited).toBe(false)
    const capped = w.advance(30, 1)
    expect(capped.substeps).toBe(1)
    expect(capped.limited).toBe(true)
    expect(capped.advanced).toBeLessThan(30)
  })
})

describe('Collisions', () => {
  it('merges touching bodies, conserving mass and momentum', () => {
    const w = new World()
    w.load([
      planet({ name: 'Big', mass: 1e-3, radius: 0.001, pos: [0, 0, 0], vel: [0.001, 0, 0] }),
      planet({ name: 'Small', mass: 1e-4, radius: 0.0005, pos: [0.01, 0, 0], vel: [-0.01, 0, 0] }),
    ])
    const m0 = w.totalMass()
    const p0 = w.totalMomentum()
    const events: MergeEvent[] = []
    w.onMerge = (e) => events.push(e)
    w.advance(5)
    expect(w.count).toBe(1)
    expect(events).toHaveLength(1)
    expect(events[0].survivorName).toBe('Big')
    expect(w.names[0]).toBe('Big')
    expect(w.totalMass()).toBeCloseTo(m0, 15)
    const p1 = w.totalMomentum()
    expect(len(sub(p1, p0))).toBeLessThan(1e-15)
    expect(w.radius[0]).toBeCloseTo(Math.cbrt(0.001 ** 3 + 0.0005 ** 3), 12)
  })

  it('promotes heavy merges to a star and then a black hole', () => {
    const w = new World()
    w.load([
      planet({ name: 'A', mass: 0.05, radius: 0.001, pos: [0, 0, 0], vel: [0, 0, 0] }),
      planet({ name: 'B', mass: 0.04, radius: 0.001, pos: [0.0015, 0, 0], vel: [0, 0, 0] }),
    ])
    w.advance(0.1)
    expect(w.count).toBe(1)
    expect(w.kind[0]).toBe(Kind.Star)

    w.load([
      sun({ name: 'S1', mass: 12, radius: 0.01, pos: [0, 0, 0] }),
      sun({ name: 'S2', mass: 10, radius: 0.01, pos: [0.015, 0, 0] }),
    ])
    w.advance(0.01)
    expect(w.count).toBe(1)
    expect(w.kind[0]).toBe(Kind.BlackHole)
    expect(w.radius[0]).toBeCloseTo(blackHoleRadius(22), 12)
  })

  it('lets bodies pass through each other when collisions are off', () => {
    const w = new World()
    w.collisions = false
    w.load([
      planet({ name: 'A', mass: 1e-6, radius: 0.001, pos: [0, 0, 0], vel: [0, 0, 0] }),
      planet({ name: 'B', mass: 1e-6, radius: 0.001, pos: [0.0005, 0, 0], vel: [0, 0, 0] }),
    ])
    w.advance(1)
    expect(w.count).toBe(2)
  })
})
