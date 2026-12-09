import { describe, expect, it } from 'vitest'
import { presetById } from '../presets'
import { World } from '../sim/world'
import { SAVE_VERSION, SaveError, deserialize, fromShareFragment, serialize, toShareFragment } from './format'

function solar() {
  const w = new World()
  w.load(presetById('solar')!.build())
  w.advance(123.4)
  return w
}

describe('save files', () => {
  it('round-trips a system exactly through JSON', () => {
    const w = solar()
    const json = JSON.stringify(serialize(w, { focus: 3, speed: 42 }, 'Mine'))
    const loaded = deserialize(JSON.parse(json))
    expect(loaded.time).toBe(w.time)
    expect(loaded.view).toEqual({ focus: 3, speed: 42 })
    expect(loaded.name).toBe('Mine')
    const original = w.bodies()
    expect(loaded.bodies).toHaveLength(original.length)
    loaded.bodies.forEach((b, i) => {
      expect(b.name).toBe(original[i].name)
      expect(b.kind).toBe(original[i].kind)
      expect(b.mass).toBe(original[i].mass)
      expect(b.radius).toBe(original[i].radius)
      expect(b.pos).toEqual(original[i].pos)
      expect(b.vel).toEqual(original[i].vel)
    })
  })

  it('stamps the current version', () => {
    expect(serialize(solar()).version).toBe(SAVE_VERSION)
  })

  it('rejects junk and files from the future', () => {
    expect(() => deserialize(null)).toThrow(SaveError)
    expect(() => deserialize({ app: 'other', bodies: [] })).toThrow(SaveError)
    expect(() => deserialize({ app: 'orbitkit', version: SAVE_VERSION + 1, bodies: [] })).toThrow(/newer/)
    expect(() => deserialize({ app: 'orbitkit', version: 1, time: 0, bodies: [{ name: 'x', mass: -1 }] })).toThrow(SaveError)
  })
})

describe('share links', () => {
  it('round-trips to 10 significant digits', () => {
    const w = solar()
    const frag = toShareFragment(serialize(w, { focus: 2, speed: 7 }))
    expect(frag.startsWith('s=')).toBe(true)
    const loaded = fromShareFragment(`#${frag}`)
    expect(loaded.view).toEqual({ focus: 2, speed: 7 })
    const original = w.bodies()
    loaded.bodies.forEach((b, i) => {
      expect(b.name).toBe(original[i].name)
      expect(b.kind).toBe(original[i].kind)
      expect(b.mass / original[i].mass).toBeCloseTo(1, 9)
      for (let a = 0; a < 3; a++) {
        expect(b.pos[a]).toBeCloseTo(original[i].pos[a], 8)
        expect(b.vel[a]).toBeCloseTo(original[i].vel[a], 10)
      }
    })
  })

  it('keeps the solar system link reasonably short', () => {
    const frag = toShareFragment(serialize(solar()))
    expect(frag.length).toBeLessThan(3000)
  })

  it('reports damaged links', () => {
    expect(() => fromShareFragment('#s=garbage!!')).toThrow(SaveError)
    expect(() => fromShareFragment('#nothing')).toThrow(SaveError)
  })
})
