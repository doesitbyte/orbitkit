import {
  BLACK_HOLE_RADIUS_BOOST,
  BLACK_HOLE_THRESHOLD,
  C_AU_PER_DAY,
  G,
  STAR_THRESHOLD,
} from './constants'

export const Kind = {
  Star: 0,
  Planet: 1,
  Moon: 2,
  Asteroid: 3,
  BlackHole: 4,
} as const
export type Kind = (typeof Kind)[keyof typeof Kind]

export const KIND_ORDER: Kind[] = [Kind.Star, Kind.Planet, Kind.Moon, Kind.Asteroid, Kind.BlackHole]

export const KIND_LABEL: Record<Kind, string> = {
  [Kind.Star]: 'Star',
  [Kind.Planet]: 'Planet',
  [Kind.Moon]: 'Moon',
  [Kind.Asteroid]: 'Asteroid',
  [Kind.BlackHole]: 'Black hole',
}

export type Vec3 = [number, number, number]
export type RGB = [number, number, number]

export interface BodyInit {
  id?: number
  name: string
  kind: Kind
  mass: number
  radius: number
  color: RGB
  pos: Vec3
  vel: Vec3
}

export function blackHoleRadius(mass: number): number {
  return ((2 * G * mass) / (C_AU_PER_DAY * C_AU_PER_DAY)) * BLACK_HOLE_RADIUS_BOOST
}

/** Rough blackbody-ish tint for a star of the given mass. */
export function starColor(mass: number): RGB {
  if (mass < 0.45) return [1.0, 0.55, 0.35]
  if (mass < 0.8) return [1.0, 0.72, 0.45]
  if (mass < 1.5) return [1.0, 0.88, 0.62]
  if (mass < 3) return [0.95, 0.95, 1.0]
  return [0.7, 0.8, 1.0]
}

export const BLACK_HOLE_COLOR: RGB = [1.0, 0.6, 0.25]

const PLANET_COLORS: RGB[] = [
  [0.45, 0.65, 1.0],
  [0.85, 0.6, 0.4],
  [0.55, 0.85, 0.65],
  [0.9, 0.8, 0.55],
  [0.75, 0.55, 0.9],
  [0.95, 0.5, 0.5],
]

let colorCursor = 0
function nextPlanetColor(): RGB {
  const c = PLANET_COLORS[colorCursor % PLANET_COLORS.length]
  colorCursor++
  return [...c] as RGB
}

/** Defaults used when a user places a new body of a given kind. */
export function defaultsFor(kind: Kind): Pick<BodyInit, 'mass' | 'radius' | 'color'> {
  switch (kind) {
    case Kind.Star:
      return { mass: 1, radius: 0.00465, color: starColor(1) }
    case Kind.Planet:
      return { mass: 3.0e-6, radius: 4.26e-5, color: nextPlanetColor() }
    case Kind.Moon:
      return { mass: 3.7e-8, radius: 1.16e-5, color: [0.78, 0.78, 0.8] }
    case Kind.Asteroid:
      return { mass: 5e-10, radius: 3.2e-6, color: [0.6, 0.55, 0.5] }
    case Kind.BlackHole:
      return { mass: 10, radius: blackHoleRadius(10), color: BLACK_HOLE_COLOR }
  }
}

/** The kind a merged body becomes, given the heavier body's kind and the new mass. */
export function promotedKind(heavier: Kind, lighter: Kind, mass: number): Kind {
  if (heavier === Kind.BlackHole || lighter === Kind.BlackHole) return Kind.BlackHole
  if (heavier === Kind.Star && mass >= BLACK_HOLE_THRESHOLD) return Kind.BlackHole
  if (heavier !== Kind.Star && mass >= STAR_THRESHOLD) return Kind.Star
  return heavier
}

const namesUsed = new Map<Kind, number>()
export function autoName(kind: Kind): string {
  const n = (namesUsed.get(kind) ?? 0) + 1
  namesUsed.set(kind, n)
  return `${KIND_LABEL[kind]} ${n}`
}
