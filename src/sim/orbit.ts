import type { Vec3 } from './bodies'
import { G } from './constants'
import type { World } from './world'

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const len = (a: Vec3) => Math.sqrt(dot(a, a))
export const normalize = (a: Vec3): Vec3 => {
  const l = len(a)
  return l > 0 ? scale(a, 1 / l) : [0, 1, 0]
}

export function posOf(w: World, i: number): Vec3 {
  return [w.pos[i * 3], w.pos[i * 3 + 1], w.pos[i * 3 + 2]]
}
export function velOf(w: World, i: number): Vec3 {
  return [w.vel[i * 3], w.vel[i * 3 + 1], w.vel[i * 3 + 2]]
}

export interface Hierarchy {
  /** Index of each body's parent, or -1 for roots. */
  parent: Int32Array
  /** Hill-sphere radius of each body (Infinity for roots). */
  hill: Float64Array
}

/**
 * Each body's parent is the lightest more-massive body whose Hill sphere contains it,
 * falling back to the more-massive body pulling on it hardest. Bodies are processed from
 * heaviest to lightest so every Hill sphere is measured against the body's own parent.
 */
export function computeHierarchy(w: World): Hierarchy {
  const n = w.count
  const hill = new Float64Array(n).fill(Infinity)
  const parent = new Int32Array(n).fill(-1)
  const dist = (i: number, j: number) => {
    const dx = w.pos[j * 3] - w.pos[i * 3]
    const dy = w.pos[j * 3 + 1] - w.pos[i * 3 + 1]
    const dz = w.pos[j * 3 + 2] - w.pos[i * 3 + 2]
    return Math.sqrt(dx * dx + dy * dy + dz * dz)
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => w.mass[b] - w.mass[a] || a - b)

  for (let oi = 0; oi < n; oi++) {
    const i = order[oi]
    let inHill = -1
    let strongest = -1
    let bestPull = 0
    for (let oj = 0; oj < oi; oj++) {
      const j = order[oj]
      const d = dist(i, j)
      if (d < hill[j] && (inHill < 0 || w.mass[j] < w.mass[inHill])) inHill = j
      const pull = w.mass[j] / (d * d)
      if (pull > bestPull) {
        bestPull = pull
        strongest = j
      }
    }
    const p = inHill >= 0 ? inHill : strongest
    parent[i] = p
    if (p >= 0) hill[i] = dist(i, p) * Math.cbrt(w.mass[i] / (3 * w.mass[p]))
  }
  return { parent, hill }
}

/** The body whose gravity dominates at a point (index), or -1 in an empty world. */
export function dominantBodyAt(w: World, p: Vec3, h: Hierarchy, testMass = 0): number {
  let best = -1
  for (let j = 0; j < w.count; j++) {
    if (w.mass[j] <= testMass) continue
    const d = len(sub(p, posOf(w, j)))
    if (d < h.hill[j] && (best < 0 || w.mass[j] < w.mass[best])) best = j
  }
  if (best >= 0) return best
  let bestPull = 0
  for (let j = 0; j < w.count; j++) {
    const d = len(sub(p, posOf(w, j)))
    const pull = w.mass[j] / (d * d)
    if (pull > bestPull) {
      bestPull = pull
      best = j
    }
  }
  return best
}

/** Normal of the plane a body orbits its parent in (or the system's plane for roots). */
export function orbitNormal(w: World, i: number, h: Hierarchy): Vec3 {
  if (i >= 0 && h.parent[i] >= 0) {
    const p = h.parent[i]
    const l = cross(sub(posOf(w, i), posOf(w, p)), sub(velOf(w, i), velOf(w, p)))
    if (len(l) > 0) return normalize(l)
  }
  return systemNormal(w)
}

export function systemNormal(w: World): Vec3 {
  const c = w.centerOfMass()
  let l: Vec3 = [0, 0, 0]
  for (let i = 0; i < w.count; i++) {
    l = add(l, scale(cross(sub(posOf(w, i), c), velOf(w, i)), w.mass[i]))
  }
  return len(l) > 1e-30 ? normalize(l) : [0, 1, 0]
}

/** Speed of a circular orbit at distance r around a mass. */
export function circularSpeed(centralMass: number, r: number, orbiterMass = 0) {
  return Math.sqrt((G * (centralMass + orbiterMass)) / r)
}

/**
 * Velocity for a circular orbit at point p around body `parent`, in the plane with the
 * given normal. Includes the parent's own velocity.
 */
export function circularVelocity(
  w: World,
  parent: number,
  p: Vec3,
  normal: Vec3,
  prograde = true,
  orbiterMass = 0,
): Vec3 {
  const rel = sub(p, posOf(w, parent))
  const r = len(rel)
  const speed = circularSpeed(w.mass[parent], r, orbiterMass)
  let dir = normalize(cross(normal, rel))
  if (!prograde) dir = scale(dir, -1)
  return add(velOf(w, parent), scale(dir, speed))
}

export interface OrbitalElements {
  /** Semi-major axis (AU); negative for hyperbolic orbits. */
  a: number
  e: number
  /** Inclination in radians against the scene's Y-up reference plane. */
  inclination: number
  /** Period in days; Infinity if unbound. */
  period: number
  bound: boolean
  periapsis: number
  apoapsis: number
  distance: number
  speed: number
}

export function elementsFrom(rel: Vec3, relVel: Vec3, mu: number): OrbitalElements {
  const r = len(rel)
  const v = len(relVel)
  const energy = (v * v) / 2 - mu / r
  const h = cross(rel, relVel)
  const hLen = len(h)
  const eVec = sub(scale(cross(relVel, h), 1 / mu), scale(rel, 1 / r))
  const e = len(eVec)
  const a = -mu / (2 * energy)
  const bound = energy < 0
  const period = bound ? 2 * Math.PI * Math.sqrt((a * a * a) / mu) : Infinity
  const inclination = hLen > 0 ? Math.acos(Math.max(-1, Math.min(1, h[1] / hLen))) : 0
  const periapsis = bound ? a * (1 - e) : (hLen * hLen) / mu / (1 + e)
  const apoapsis = bound ? a * (1 + e) : Infinity
  return { a, e, inclination, period, bound, periapsis, apoapsis, distance: r, speed: v }
}

export function elementsOf(w: World, i: number, parent: number): OrbitalElements | null {
  if (parent < 0) return null
  const mu = G * (w.mass[i] + w.mass[parent])
  return elementsFrom(sub(posOf(w, i), posOf(w, parent)), sub(velOf(w, i), velOf(w, parent)), mu)
}

const DEG = Math.PI / 180

/**
 * Classical (ecliptic) orbital elements → state vector relative to the parent, returned in
 * scene coordinates (ecliptic X → X, ecliptic Z/north → Y up, ecliptic Y → -Z).
 */
export function stateFromElements(
  mu: number,
  a: number,
  e: number,
  iDeg: number,
  nodeDeg: number,
  argPeriDeg: number,
  meanAnomalyDeg: number,
): { pos: Vec3; vel: Vec3 } {
  const M = meanAnomalyDeg * DEG
  let E = M
  for (let k = 0; k < 50; k++) {
    const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E))
    E -= dE
    if (Math.abs(dE) < 1e-14) break
  }
  const cosE = Math.cos(E)
  const sinE = Math.sin(E)
  const b = a * Math.sqrt(1 - e * e)
  const xp = a * (cosE - e)
  const yp = b * sinE
  const n = Math.sqrt(mu / (a * a * a))
  const edot = n / (1 - e * cosE)
  const vxp = -a * sinE * edot
  const vyp = b * cosE * edot

  const i = iDeg * DEG
  const O = nodeDeg * DEG
  const w = argPeriDeg * DEG
  const cO = Math.cos(O)
  const sO = Math.sin(O)
  const cw = Math.cos(w)
  const sw = Math.sin(w)
  const ci = Math.cos(i)
  const si = Math.sin(i)
  const r11 = cO * cw - sO * sw * ci
  const r12 = -cO * sw - sO * cw * ci
  const r21 = sO * cw + cO * sw * ci
  const r22 = -sO * sw + cO * cw * ci
  const r31 = sw * si
  const r32 = cw * si
  const ex = r11 * xp + r12 * yp
  const ey = r21 * xp + r22 * yp
  const ez = r31 * xp + r32 * yp
  const evx = r11 * vxp + r12 * vyp
  const evy = r21 * vxp + r22 * vyp
  const evz = r31 * vxp + r32 * vyp
  return { pos: [ex, ez, -ey], vel: [evx, evz, -evy] }
}
