import { type BodyInit, Kind, type RGB, type Vec3, starColor } from '../sim/bodies'
import { AU_KM, G, SOLAR_MASS_KG } from '../sim/constants'
import { add, stateFromElements } from '../sim/orbit'
import { World } from '../sim/world'

export interface Preset {
  id: string
  name: string
  description: string
  build: () => BodyInit[]
}

const km = (v: number) => v / AU_KM
const kg = (v: number) => v / SOLAR_MASS_KG

/** Centre-of-mass frame at rest, so the system doesn't drift off-screen. */
function recentered(bodies: BodyInit[]): BodyInit[] {
  const w = new World(Math.max(bodies.length, 1))
  w.load(bodies)
  w.recenter()
  return w.bodies()
}

interface PlanetSpec {
  name: string
  mass: number
  radiusKm: number
  color: RGB
  // J2000 mean elements: a (AU), e, i, Ω, ϖ (longitude of perihelion), L (mean longitude), in degrees.
  el: [number, number, number, number, number, number]
}

const PLANETS: PlanetSpec[] = [
  { name: 'Mercury', mass: 1.6601e-7, radiusKm: 2439.7, color: [0.62, 0.6, 0.58], el: [0.38709927, 0.20563593, 7.00497902, 48.33076593, 77.45779628, 252.2503235] },
  { name: 'Venus', mass: 2.4478e-6, radiusKm: 6051.8, color: [0.93, 0.82, 0.6], el: [0.72333566, 0.00677672, 3.39467605, 76.67984255, 131.60246718, 181.9790995] },
  { name: 'Earth', mass: 3.003e-6, radiusKm: 6371, color: [0.35, 0.6, 1.0], el: [1.00000261, 0.01671123, 0.00001531, 0, 102.93768193, 100.46457166] },
  { name: 'Mars', mass: 3.2271e-7, radiusKm: 3389.5, color: [0.9, 0.45, 0.3], el: [1.52371034, 0.0933941, 1.84969142, 49.55953891, 336.0563704, 355.44656795] },
  { name: 'Jupiter', mass: 9.5479e-4, radiusKm: 69911, color: [0.86, 0.72, 0.55], el: [5.202887, 0.04838624, 1.30439695, 100.47390909, 14.72847983, 34.39644051] },
  { name: 'Saturn', mass: 2.8589e-4, radiusKm: 58232, color: [0.92, 0.82, 0.6], el: [9.53667594, 0.05386179, 2.48599187, 113.66242448, 92.59887831, 49.95424423] },
  { name: 'Uranus', mass: 4.3662e-5, radiusKm: 25362, color: [0.6, 0.85, 0.9], el: [19.18916464, 0.04725744, 0.77263783, 74.01692503, 170.9542763, 313.23810451] },
  { name: 'Neptune', mass: 5.1514e-5, radiusKm: 24622, color: [0.35, 0.5, 1.0], el: [30.06992276, 0.00859048, 1.77004347, 131.78422574, 44.96476227, 304.87997031] },
]

interface MoonSpec {
  name: string
  parent: string
  massKg: number
  radiusKm: number
  aKm: number
  e: number
  i: number
  phase: number
  color: RGB
}

const MOONS: MoonSpec[] = [
  { name: 'Moon', parent: 'Earth', massKg: 7.342e22, radiusKm: 1737.4, aKm: 384_399, e: 0.0549, i: 5.145, phase: 0, color: [0.8, 0.8, 0.8] },
  { name: 'Io', parent: 'Jupiter', massKg: 8.932e22, radiusKm: 1821.6, aKm: 421_700, e: 0.0041, i: 2.2, phase: 0, color: [0.95, 0.85, 0.45] },
  { name: 'Europa', parent: 'Jupiter', massKg: 4.8e22, radiusKm: 1560.8, aKm: 671_034, e: 0.009, i: 1.8, phase: 90, color: [0.85, 0.8, 0.7] },
  { name: 'Ganymede', parent: 'Jupiter', massKg: 1.4819e23, radiusKm: 2634.1, aKm: 1_070_412, e: 0.0013, i: 2.2, phase: 200, color: [0.7, 0.66, 0.6] },
  { name: 'Callisto', parent: 'Jupiter', massKg: 1.0759e23, radiusKm: 2410.3, aKm: 1_882_709, e: 0.0074, i: 2.0, phase: 300, color: [0.55, 0.5, 0.45] },
  { name: 'Titan', parent: 'Saturn', massKg: 1.3452e23, radiusKm: 2574.7, aKm: 1_221_870, e: 0.0288, i: 27.0, phase: 45, color: [0.9, 0.7, 0.4] },
  { name: 'Triton', parent: 'Neptune', massKg: 2.14e22, radiusKm: 1353.4, aKm: 354_759, e: 0.000016, i: 130, phase: 120, color: [0.8, 0.75, 0.8] },
]

function solarSystem(): BodyInit[] {
  const bodies: BodyInit[] = [
    { name: 'Sun', kind: Kind.Star, mass: 1, radius: km(696_000), color: starColor(1), pos: [0, 0, 0], vel: [0, 0, 0] },
  ]
  const byName = new Map<string, BodyInit>()
  for (const p of PLANETS) {
    const [a, e, i, node, varpi, L] = p.el
    const s = stateFromElements(G * (1 + p.mass), a, e, i, node, varpi - node, L - varpi)
    const b: BodyInit = { name: p.name, kind: Kind.Planet, mass: p.mass, radius: km(p.radiusKm), color: p.color, pos: s.pos, vel: s.vel }
    bodies.push(b)
    byName.set(p.name, b)
  }
  for (const m of MOONS) {
    const parent = byName.get(m.parent)!
    const mass = kg(m.massKg)
    const s = stateFromElements(G * (parent.mass + mass), km(m.aKm), m.e, m.i, 0, 0, m.phase)
    bodies.push({
      name: m.name,
      kind: Kind.Moon,
      mass,
      radius: km(m.radiusKm),
      color: m.color,
      pos: add(parent.pos, s.pos),
      vel: add(parent.vel, s.vel),
    })
  }
  return recentered(bodies)
}

function binaryStar(): BodyInit[] {
  // Two stars on a circular orbit 1 AU apart, plus a circumbinary planet.
  const m1 = 1
  const m2 = 0.8
  const M = m1 + m2
  const d = 1
  const vRel = Math.sqrt((G * M) / d)
  const planetR = 4
  const vp = Math.sqrt((G * M) / planetR)
  return recentered([
    { name: 'Alpha', kind: Kind.Star, mass: m1, radius: km(696_000), color: starColor(m1), pos: [(d * m2) / M, 0, 0], vel: [0, 0, (-vRel * m2) / M] },
    { name: 'Beta', kind: Kind.Star, mass: m2, radius: km(600_000), color: starColor(m2), pos: [(-d * m1) / M, 0, 0], vel: [0, 0, (vRel * m1) / M] },
    { name: 'Circe', kind: Kind.Planet, mass: 3e-6, radius: km(6371), color: [0.85, 0.6, 0.4], pos: [0, 0, -planetR], vel: [-vp, 0, 0] },
  ])
}

function figureEight(): BodyInit[] {
  // Chenciner & Montgomery (2000) choreography in G = M = L = 1 units, scaled to AU / M☉ / days.
  const L = 1
  const T = Math.sqrt((L * L * L) / G)
  const vs = L / T
  const x1: Vec3 = [0.97000436, 0, 0.24308753]
  const v3: Vec3 = [-0.93240737, 0, 0.86473146]
  const r = km(696_000)
  const s = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k]
  return recentered([
    { name: 'Aster', kind: Kind.Star, mass: 1, radius: r, color: starColor(1.2), pos: s(x1, L), vel: s(v3, -0.5 * vs) },
    { name: 'Bryn', kind: Kind.Star, mass: 1, radius: r, color: starColor(0.6), pos: s(x1, -L), vel: s(v3, -0.5 * vs) },
    { name: 'Corva', kind: Kind.Star, mass: 1, radius: r, color: starColor(2.5), pos: [0, 0, 0], vel: s(v3, vs) },
  ])
}

export const PRESETS: Preset[] = [
  { id: 'solar', name: 'Solar System', description: 'The Sun, eight planets and seven major moons (J2000 elements).', build: solarSystem },
  { id: 'binary', name: 'Binary Star', description: 'Two stars locked in orbit with a planet circling both.', build: binaryStar },
  { id: 'figure8', name: 'Figure-Eight', description: 'Three equal stars chasing each other along a figure eight.', build: figureEight },
  { id: 'empty', name: 'Empty Space', description: 'Nothing at all. Start from scratch.', build: () => [] },
]

export function presetById(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id)
}

/** Period of the figure-eight choreography in days (for tests). */
export const FIGURE_EIGHT_PERIOD = 6.32591398 * Math.sqrt(1 / G)
