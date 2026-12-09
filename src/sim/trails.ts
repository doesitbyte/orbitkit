import type { Vec3 } from './bodies'
import type { World } from './world'

export const TRAIL_LEN = 300

export interface Track {
  pos: Float64Array
  t: Float64Array
  /** Next write slot. */
  head: number
  size: number
  /** Simulated days between samples. */
  interval: number
  lastT: number
}

/**
 * Per-body ring buffers of absolute positions, sampled every `interval` simulated days.
 * Intervals are tuned per body (about one orbit fits in the buffer).
 */
export class TrailStore {
  readonly tracks = new Map<number, Track>()
  defaultInterval = 0.5

  private create(): Track {
    return {
      pos: new Float64Array(TRAIL_LEN * 3),
      t: new Float64Array(TRAIL_LEN),
      head: 0,
      size: 0,
      interval: this.defaultInterval,
      lastT: -Infinity,
    }
  }

  sample(w: World) {
    const now = w.time
    for (let i = 0; i < w.count; i++) {
      const id = w.ids[i]
      let tr = this.tracks.get(id)
      if (!tr) {
        tr = this.create()
        this.tracks.set(id, tr)
      }
      if (now - tr.lastT < tr.interval) continue
      const k = tr.head * 3
      tr.pos[k] = w.pos[i * 3]
      tr.pos[k + 1] = w.pos[i * 3 + 1]
      tr.pos[k + 2] = w.pos[i * 3 + 2]
      tr.t[tr.head] = now
      tr.head = (tr.head + 1) % TRAIL_LEN
      if (tr.size < TRAIL_LEN) tr.size++
      tr.lastT = now
    }
  }

  setInterval(id: number, interval: number) {
    const tr = this.tracks.get(id)
    if (tr) tr.interval = interval
  }

  remove(id: number) {
    this.tracks.delete(id)
  }

  /** Drop tracks of bodies no longer in the world. */
  prune(w: World) {
    for (const id of this.tracks.keys()) if (!w.has(id)) this.tracks.delete(id)
  }

  clear() {
    this.tracks.clear()
  }

  /** Index into the ring buffer of the k-th oldest sample. */
  static slot(tr: Track, k: number) {
    return (tr.head - tr.size + k + TRAIL_LEN) % TRAIL_LEN
  }

  /** Linearly interpolated position of a body at time t, or null if outside its history. */
  positionAt(id: number, t: number, out: Vec3): Vec3 | null {
    const tr = this.tracks.get(id)
    if (!tr || tr.size === 0) return null
    const first = TrailStore.slot(tr, 0)
    if (t < tr.t[first]) return null
    // Binary search over the chronologically ordered samples.
    let lo = 0
    let hi = tr.size - 1
    const last = TrailStore.slot(tr, hi)
    if (t >= tr.t[last]) {
      out[0] = tr.pos[last * 3]
      out[1] = tr.pos[last * 3 + 1]
      out[2] = tr.pos[last * 3 + 2]
      return out
    }
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (tr.t[TrailStore.slot(tr, mid)] <= t) lo = mid
      else hi = mid
    }
    const a = TrailStore.slot(tr, lo)
    const b = TrailStore.slot(tr, hi)
    const span = tr.t[b] - tr.t[a]
    const f = span > 0 ? (t - tr.t[a]) / span : 0
    for (let c = 0; c < 3; c++) out[c] = tr.pos[a * 3 + c] + (tr.pos[b * 3 + c] - tr.pos[a * 3 + c]) * f
    return out
  }
}
