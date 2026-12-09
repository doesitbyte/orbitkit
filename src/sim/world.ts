import {
  BLACK_HOLE_COLOR,
  type BodyInit,
  Kind,
  type RGB,
  type Vec3,
  blackHoleRadius,
  promotedKind,
  starColor,
} from './bodies'
import {
  BLACK_HOLE_CAPTURE,
  ETA,
  G,
  MAX_BODIES,
  MAX_DT,
  MIN_DT,
  SOFTENING,
} from './constants'

export interface MergeEvent {
  survivorId: number
  absorbedId: number
  survivorName: string
  absorbedName: string
  pos: Vec3
  mass: number
  radius: number
  kind: Kind
  promoted: boolean
}

export interface AdvanceResult {
  /** Simulated days actually advanced (may be less than requested if the budget ran out). */
  advanced: number
  substeps: number
  /** True when the pair-operation budget cut the advance short. */
  limited: boolean
}

/**
 * N-body world stored in flat typed arrays so the hot loop never allocates.
 * Bodies have stable ids; their array index can change when others are removed.
 */
export class World {
  readonly capacity: number
  count = 0
  /** Simulated time in days. */
  time = 0
  collisions = true

  readonly pos: Float64Array
  readonly vel: Float64Array
  readonly acc: Float64Array
  readonly mass: Float64Array
  readonly radius: Float64Array
  /** Distance to the nearest other body, refreshed by every force pass. */
  readonly nearest: Float64Array
  /** Index of that nearest body (-1 if alone). */
  readonly nearestIdx: Int32Array
  readonly kind: Uint8Array
  readonly color: Float32Array
  readonly ids: Int32Array
  names: string[] = []

  /** Called for every merge, in order. */
  onMerge: ((e: MergeEvent) => void) | null = null
  /** Called after every substep (used for trail sampling). */
  onSubstep: ((w: World) => void) | null = null

  private nextId = 1
  private idToIndex = new Map<number, number>()
  private accValid = false
  /** Squared dynamical timescale of the tightest pair (days²), from the last force pass. */
  private minTimescale2 = Infinity
  private pendingPairs: number[] = []

  constructor(capacity = MAX_BODIES) {
    this.capacity = capacity
    this.pos = new Float64Array(capacity * 3)
    this.vel = new Float64Array(capacity * 3)
    this.acc = new Float64Array(capacity * 3)
    this.mass = new Float64Array(capacity)
    this.radius = new Float64Array(capacity)
    this.nearest = new Float64Array(capacity)
    this.nearestIdx = new Int32Array(capacity)
    this.kind = new Uint8Array(capacity)
    this.color = new Float32Array(capacity * 3)
    this.ids = new Int32Array(capacity)
  }

  get full(): boolean {
    return this.count >= this.capacity
  }

  add(b: BodyInit): number {
    if (this.full) throw new Error(`World is full (${this.capacity} bodies)`)
    const i = this.count++
    const id = b.id !== undefined && !this.idToIndex.has(b.id) ? b.id : this.nextId
    this.nextId = Math.max(this.nextId, id + 1)
    this.ids[i] = id
    this.idToIndex.set(id, i)
    this.writeBody(i, b)
    this.accValid = false
    return id
  }

  private writeBody(i: number, b: BodyInit) {
    this.names[i] = b.name
    this.kind[i] = b.kind
    this.mass[i] = b.mass
    this.radius[i] = b.radius
    this.color.set(b.color, i * 3)
    this.pos.set(b.pos, i * 3)
    this.vel.set(b.vel, i * 3)
    this.acc.fill(0, i * 3, i * 3 + 3)
    this.nearest[i] = Infinity
  }

  indexOf(id: number): number {
    return this.idToIndex.get(id) ?? -1
  }

  has(id: number): boolean {
    return this.idToIndex.has(id)
  }

  get(id: number): BodyInit | null {
    const i = this.indexOf(id)
    return i < 0 ? null : this.bodyAt(i)
  }

  bodyAt(i: number): BodyInit {
    const p = this.pos
    const v = this.vel
    const c = this.color
    const k = i * 3
    return {
      id: this.ids[i],
      name: this.names[i],
      kind: this.kind[i] as Kind,
      mass: this.mass[i],
      radius: this.radius[i],
      color: [c[k], c[k + 1], c[k + 2]],
      pos: [p[k], p[k + 1], p[k + 2]],
      vel: [v[k], v[k + 1], v[k + 2]],
    }
  }

  bodies(): BodyInit[] {
    const out: BodyInit[] = []
    for (let i = 0; i < this.count; i++) out.push(this.bodyAt(i))
    return out
  }

  /** Update some fields of a body. */
  update(id: number, patch: Partial<Omit<BodyInit, 'id'>>): boolean {
    const i = this.indexOf(id)
    if (i < 0) return false
    this.writeBody(i, { ...this.bodyAt(i), ...patch })
    this.accValid = false
    return true
  }

  remove(id: number): boolean {
    const i = this.indexOf(id)
    if (i < 0) return false
    this.removeAt(i)
    return true
  }

  /** Swap-remove: the last body moves into slot i. */
  private removeAt(i: number) {
    const last = this.count - 1
    this.idToIndex.delete(this.ids[i])
    if (i !== last) {
      const k = i * 3
      const l = last * 3
      for (let a = 0; a < 3; a++) {
        this.pos[k + a] = this.pos[l + a]
        this.vel[k + a] = this.vel[l + a]
        this.acc[k + a] = this.acc[l + a]
        this.color[k + a] = this.color[l + a]
      }
      this.mass[i] = this.mass[last]
      this.radius[i] = this.radius[last]
      this.nearest[i] = this.nearest[last]
      this.nearestIdx[i] = -1
      this.kind[i] = this.kind[last]
      this.ids[i] = this.ids[last]
      this.names[i] = this.names[last]
      this.idToIndex.set(this.ids[i], i)
    }
    this.names.length = last
    this.count = last
    this.accValid = false
  }

  clear() {
    this.count = 0
    this.time = 0
    this.names = []
    this.idToIndex.clear()
    this.accValid = false
  }

  load(bodies: BodyInit[], time = 0) {
    this.clear()
    this.time = time
    for (const b of bodies) this.add(b)
  }

  clone(): World {
    const w = new World(this.capacity)
    w.collisions = this.collisions
    w.load(this.bodies(), this.time)
    return w
  }

  /** Radius within which this body absorbs others. */
  captureRadius(i: number): number {
    return this.kind[i] === Kind.BlackHole ? this.radius[i] * BLACK_HOLE_CAPTURE : this.radius[i]
  }

  /** O(n²) force pass. Also records nearest neighbours, the tightest timescale and touching pairs. */
  computeForces() {
    const n = this.count
    const { pos, vel, acc, mass, radius, nearest, nearestIdx } = this
    acc.fill(0, 0, n * 3)
    nearest.fill(Infinity, 0, n)
    nearestIdx.fill(-1, 0, n)
    let minT2 = Infinity
    const pairs = this.pendingPairs
    pairs.length = 0
    const collide = this.collisions

    for (let i = 0; i < n; i++) {
      const ix = i * 3
      const xi = pos[ix]
      const yi = pos[ix + 1]
      const zi = pos[ix + 2]
      const vxi = vel[ix]
      const vyi = vel[ix + 1]
      const vzi = vel[ix + 2]
      const mi = mass[i]
      const ri = radius[i]
      const capI = collide ? this.captureRadius(i) : 0
      let axi = 0
      let ayi = 0
      let azi = 0
      for (let j = i + 1; j < n; j++) {
        const jx = j * 3
        const dx = pos[jx] - xi
        const dy = pos[jx + 1] - yi
        const dz = pos[jx + 2] - zi
        const r2 = dx * dx + dy * dy + dz * dz
        const d = Math.sqrt(r2)
        const eps = SOFTENING * (ri + radius[j])
        const s2 = r2 + eps * eps
        const inv3 = 1 / (s2 * Math.sqrt(s2))
        const mj = mass[j]
        const fi = G * mj * inv3
        const fj = G * mi * inv3
        axi += dx * fi
        ayi += dy * fi
        azi += dz * fi
        acc[jx] -= dx * fj
        acc[jx + 1] -= dy * fj
        acc[jx + 2] -= dz * fj

        if (d < nearest[i]) {
          nearest[i] = d
          nearestIdx[i] = j
        }
        if (d < nearest[j]) {
          nearest[j] = d
          nearestIdx[j] = i
        }

        // Dynamical timescale: free-fall time and crossing time of the pair.
        const mu = G * (mi + mj)
        if (mu > 0) {
          const tff2 = (s2 * Math.sqrt(s2)) / mu
          if (tff2 < minT2) minT2 = tff2
        }
        const dvx = vel[jx] - vxi
        const dvy = vel[jx + 1] - vyi
        const dvz = vel[jx + 2] - vzi
        const v2 = dvx * dvx + dvy * dvy + dvz * dvz
        if (v2 > 0) {
          const tc2 = s2 / v2
          if (tc2 < minT2) minT2 = tc2
        }

        if (collide && d < capI + this.captureRadius(j)) pairs.push(i, j)
      }
      acc[ix] += axi
      acc[ix + 1] += ayi
      acc[ix + 2] += azi
    }
    this.minTimescale2 = minT2
    this.accValid = true
  }

  /** Forces plus merging of any touching pairs, repeated until nothing touches. */
  private forcesAndMerges() {
    this.computeForces()
    while (this.pendingPairs.length > 0) {
      this.resolveMerges()
      this.computeForces()
    }
  }

  private resolveMerges() {
    const pairs = this.pendingPairs.slice()
    // Resolve by id because indices shift as bodies are removed.
    const idPairs: [number, number][] = []
    for (let p = 0; p < pairs.length; p += 2) idPairs.push([this.ids[pairs[p]], this.ids[pairs[p + 1]]])
    for (const [a, b] of idPairs) {
      const i = this.indexOf(a)
      const j = this.indexOf(b)
      if (i < 0 || j < 0) continue
      this.merge(i, j)
    }
  }

  /** Merge bodies i and j, conserving mass and momentum. The heavier body survives. */
  private merge(i: number, j: number) {
    let s = i
    let t = j
    if (this.mass[j] > this.mass[i]) {
      s = j
      t = i
    }
    const ms = this.mass[s]
    const mt = this.mass[t]
    const m = ms + mt
    const sk = s * 3
    const tk = t * 3
    const pos: Vec3 = [0, 0, 0]
    const vel: Vec3 = [0, 0, 0]
    for (let a = 0; a < 3; a++) {
      pos[a] = (ms * this.pos[sk + a] + mt * this.pos[tk + a]) / m
      vel[a] = (ms * this.vel[sk + a] + mt * this.vel[tk + a]) / m
    }
    const oldKind = this.kind[s] as Kind
    const kind = promotedKind(oldKind, this.kind[t] as Kind, m)
    let radius = Math.cbrt(this.radius[s] ** 3 + this.radius[t] ** 3)
    let color: RGB = [0, 0, 0]
    for (let a = 0; a < 3; a++) color[a] = (ms * this.color[sk + a] + mt * this.color[tk + a]) / m
    if (kind === Kind.BlackHole) {
      radius = blackHoleRadius(m)
      color = [...BLACK_HOLE_COLOR]
    } else if (kind === Kind.Star && oldKind !== Kind.Star) {
      color = starColor(m)
    }

    const event: MergeEvent = {
      survivorId: this.ids[s],
      absorbedId: this.ids[t],
      survivorName: this.names[s],
      absorbedName: this.names[t],
      pos,
      mass: m,
      radius,
      kind,
      promoted: kind !== oldKind,
    }
    this.mass[s] = m
    this.radius[s] = radius
    this.kind[s] = kind
    this.pos.set(pos, sk)
    this.vel.set(vel, sk)
    this.color.set(color, sk)
    this.removeAt(t)
    this.onMerge?.(event)
  }

  /** Step size the integrator would choose right now. */
  suggestedDt(): number {
    if (!this.accValid) this.forcesAndMerges()
    const dt = ETA * Math.sqrt(this.minTimescale2)
    return Math.min(MAX_DT, Math.max(MIN_DT, dt))
  }

  /** One kick-drift-kick leapfrog step of size dt. */
  stepOnce(dt: number) {
    if (!this.accValid) this.forcesAndMerges()
    const n3 = this.count * 3
    const { pos, vel, acc } = this
    const h = dt * 0.5
    for (let k = 0; k < n3; k++) {
      vel[k] += acc[k] * h
      pos[k] += vel[k] * dt
    }
    this.forcesAndMerges()
    const m3 = this.count * 3
    for (let k = 0; k < m3; k++) vel[k] += acc[k] * h
    this.time += dt
    this.onSubstep?.(this)
  }

  /**
   * Advance by `days`, splitting into adaptive substeps. Stops early once `pairBudget`
   * pair interactions have been spent (always performs at least one substep).
   */
  advance(days: number, pairBudget = Infinity): AdvanceResult {
    let remaining = days
    let substeps = 0
    let ops = 0
    let limited = false
    while (remaining > 1e-12) {
      const pairs = (this.count * (this.count - 1)) / 2
      if (substeps > 0 && ops + pairs > pairBudget) {
        limited = true
        break
      }
      const dt = Math.min(remaining, this.suggestedDt())
      this.stepOnce(dt)
      remaining -= dt
      substeps++
      ops += pairs
    }
    return { advanced: days - remaining, substeps, limited }
  }

  totalMomentum(): Vec3 {
    const p: Vec3 = [0, 0, 0]
    for (let i = 0; i < this.count; i++) {
      for (let a = 0; a < 3; a++) p[a] += this.mass[i] * this.vel[i * 3 + a]
    }
    return p
  }

  totalMass(): number {
    let m = 0
    for (let i = 0; i < this.count; i++) m += this.mass[i]
    return m
  }

  centerOfMass(): Vec3 {
    const c: Vec3 = [0, 0, 0]
    const m = this.totalMass()
    if (m === 0) return c
    for (let i = 0; i < this.count; i++) {
      for (let a = 0; a < 3; a++) c[a] += this.mass[i] * this.pos[i * 3 + a]
    }
    return [c[0] / m, c[1] / m, c[2] / m]
  }

  /** Total kinetic + potential energy (with the same softening the integrator uses). */
  totalEnergy(): number {
    let e = 0
    const n = this.count
    for (let i = 0; i < n; i++) {
      const k = i * 3
      const v2 = this.vel[k] ** 2 + this.vel[k + 1] ** 2 + this.vel[k + 2] ** 2
      e += 0.5 * this.mass[i] * v2
      for (let j = i + 1; j < n; j++) {
        const l = j * 3
        const r2 =
          (this.pos[l] - this.pos[k]) ** 2 +
          (this.pos[l + 1] - this.pos[k + 1]) ** 2 +
          (this.pos[l + 2] - this.pos[k + 2]) ** 2
        const eps = SOFTENING * (this.radius[i] + this.radius[j])
        e -= (G * this.mass[i] * this.mass[j]) / Math.sqrt(r2 + eps * eps)
      }
    }
    return e
  }

  /** Shift so the center of mass is at the origin and at rest. */
  recenter() {
    const m = this.totalMass()
    if (m === 0) return
    const c = this.centerOfMass()
    const p = this.totalMomentum()
    for (let i = 0; i < this.count; i++) {
      for (let a = 0; a < 3; a++) {
        this.pos[i * 3 + a] -= c[a]
        this.vel[i * 3 + a] -= p[a] / m
      }
    }
    this.accValid = false
  }
}
