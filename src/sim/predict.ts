import type { Vec3 } from './bodies'
import { G, SOFTENING } from './constants'
import type { World } from './world'

/**
 * The future of the existing bodies, recorded at fixed steps. Built incrementally (a slice per
 * frame) so starting a drag never freezes the page. Collisions are ignored in the ghost.
 */
export class Ghost {
  readonly n: number
  readonly dt: number
  readonly maxSteps: number
  readonly t0: number
  readonly structure: number
  readonly ids: Int32Array
  readonly mass: Float64Array
  readonly capture: Float64Array
  readonly radius: Float64Array
  /** Positions per recorded step: [(step * n + i) * 3]. */
  readonly pos: Float64Array
  /** Number of recorded steps (step 0 is the starting state). */
  steps = 0
  private readonly sim: World
  private readonly pairs: number

  constructor(world: World, horizon: number, maxSteps: number, structure: number) {
    this.sim = world.clone()
    this.sim.collisions = false
    this.n = this.sim.count
    this.dt = horizon / maxSteps
    this.maxSteps = maxSteps
    this.t0 = world.time
    this.structure = structure
    this.ids = this.sim.ids.slice(0, this.n)
    this.mass = this.sim.mass.slice(0, this.n)
    this.radius = this.sim.radius.slice(0, this.n)
    this.capture = new Float64Array(this.n)
    for (let i = 0; i < this.n; i++) this.capture[i] = this.sim.captureRadius(i)
    this.pos = new Float64Array((maxSteps + 1) * this.n * 3)
    this.pairs = Math.max(1, (this.n * (this.n - 1)) / 2)
    this.record()
  }

  get complete() {
    return this.steps > this.maxSteps
  }

  private record() {
    this.pos.set(this.sim.pos.subarray(0, this.n * 3), this.steps * this.n * 3)
    this.steps++
  }

  /** Simulate further, spending at most `pairBudget` pair interactions. */
  extend(pairBudget: number) {
    let spent = 0
    while (!this.complete && spent < pairBudget) {
      const res = this.sim.advance(this.dt)
      spent += res.substeps * this.pairs
      this.record()
    }
  }

  indexOfId(id: number) {
    for (let i = 0; i < this.n; i++) if (this.ids[i] === id) return i
    return -1
  }

  /** Interpolated absolute position of ghost body i at ghost time t (days since t0). */
  positionAt(i: number, t: number, out: Vec3): Vec3 | null {
    const f = t / this.dt
    const k = Math.floor(f)
    if (k < 0 || k + 1 >= this.steps) return null
    const a = (k * this.n + i) * 3
    const b = ((k + 1) * this.n + i) * 3
    const u = f - k
    for (let c = 0; c < 3; c++) out[c] = this.pos[a + c] + (this.pos[b + c] - this.pos[a + c]) * u
    return out
  }
}

export interface Prediction {
  /** Absolute positions along the path, flattened xyz. */
  points: Float64Array
  /** Ghost time of each point (days since ghost t0). */
  times: Float64Array
  count: number
  /** Ghost body index hit, or -1. */
  hit: number
}

const MAX_POINTS = 2000

/**
 * Integrate a massless test particle through the ghost's recorded future, starting at ghost
 * time `tStart`. Stops on collision, at `maxTime`, or where the ghost ends.
 */
export function predictPath(ghost: Ghost, x0: Vec3, v0: Vec3, tStart: number, maxTime: number, out?: Prediction): Prediction {
  const res: Prediction = out ?? {
    points: new Float64Array(MAX_POINTS * 3),
    times: new Float64Array(MAX_POINTS),
    count: 0,
    hit: -1,
  }
  res.count = 0
  res.hit = -1
  const n = ghost.n
  const x: Vec3 = [...x0]
  const v: Vec3 = [...v0]
  const a: Vec3 = [0, 0, 0]
  const bodyPos = new Float64Array(n * 3)
  const end = Math.min(tStart + maxTime, (ghost.steps - 1) * ghost.dt)
  const span = end - tStart
  if (span <= 0) return res
  const stride = Math.max(1, Math.ceil(span / ghost.dt / (MAX_POINTS - 1)))

  const bodiesAt = (t: number) => {
    const f = t / ghost.dt
    const k = Math.min(Math.floor(f), ghost.steps - 2)
    const u = f - k
    const A = k * n * 3
    const B = (k + 1) * n * 3
    for (let c = 0; c < n * 3; c++) bodyPos[c] = ghost.pos[A + c] + (ghost.pos[B + c] - ghost.pos[A + c]) * u
  }

  // Gravity on the particle; returns the shortest free-fall time to any body (squared).
  const accel = (): number => {
    a[0] = a[1] = a[2] = 0
    let minT2 = Infinity
    for (let j = 0; j < n; j++) {
      const dx = bodyPos[j * 3] - x[0]
      const dy = bodyPos[j * 3 + 1] - x[1]
      const dz = bodyPos[j * 3 + 2] - x[2]
      const eps = SOFTENING * ghost.radius[j]
      const s2 = dx * dx + dy * dy + dz * dz + eps * eps
      const s = Math.sqrt(s2)
      const gm = G * ghost.mass[j]
      if (gm <= 0) continue
      const inv3 = gm / (s2 * s)
      a[0] += dx * inv3
      a[1] += dy * inv3
      a[2] += dz * inv3
      const t2 = (s2 * s) / gm
      if (t2 < minT2) minT2 = t2
    }
    return minT2
  }

  const push = (t: number) => {
    if (res.count >= MAX_POINTS) return
    res.points[res.count * 3] = x[0]
    res.points[res.count * 3 + 1] = x[1]
    res.points[res.count * 3 + 2] = x[2]
    res.times[res.count] = t
    res.count++
  }

  let t = tStart
  bodiesAt(t)
  let minT2 = accel()
  push(t)
  let step = 0
  while (t < end - 1e-12) {
    const target = Math.min(end, t + ghost.dt)
    // Substep when close to something so slingshots stay accurate.
    const sub = Math.min(64, Math.max(1, Math.ceil((target - t) / (0.02 * Math.sqrt(minT2)))))
    const h = (target - t) / sub
    for (let s = 0; s < sub; s++) {
      v[0] += a[0] * h * 0.5
      v[1] += a[1] * h * 0.5
      v[2] += a[2] * h * 0.5
      x[0] += v[0] * h
      x[1] += v[1] * h
      x[2] += v[2] * h
      t += h
      bodiesAt(t)
      minT2 = accel()
      v[0] += a[0] * h * 0.5
      v[1] += a[1] * h * 0.5
      v[2] += a[2] * h * 0.5
      for (let j = 0; j < n; j++) {
        const dx = bodyPos[j * 3] - x[0]
        const dy = bodyPos[j * 3 + 1] - x[1]
        const dz = bodyPos[j * 3 + 2] - x[2]
        const c = ghost.capture[j]
        if (dx * dx + dy * dy + dz * dz < c * c) {
          res.hit = j
          push(t)
          return res
        }
      }
    }
    step++
    if (step % stride === 0) push(t)
  }
  push(t)
  return res
}
