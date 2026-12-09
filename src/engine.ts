import { presetById } from './presets'
import { type BodyInit, Kind, type Vec3 } from './sim/bodies'
import { type Hierarchy, computeHierarchy, elementsOf } from './sim/orbit'
import { TRAIL_LEN, TrailStore } from './sim/trails'
import { type MergeEvent, World } from './sim/world'
import { useUI } from './store/ui'

/**
 * The live simulation. Deliberately outside React: components read these typed arrays every
 * frame, and only coarse UI state lives in the Zustand store.
 */
export const world = new World()
export const trails = new TrailStore()

/** Max pair interactions per rendered frame before the sim slows down instead of the UI. */
const PAIR_BUDGET = 2_000_000

interface Burst {
  survivorId: number
  pos: Vec3
  radius: number
  start: number
  seed: number
}

export const engine = {
  hierarchy: computeHierarchy(world) as Hierarchy,
  /** For each body, the index of the star lighting it (its nearest star ancestor), or -1. */
  light: new Int32Array(0),
  /** Absolute position (AU) that maps to the render-space origin. */
  origin: [0, 0, 0] as Vec3,
  bursts: [] as Burst[],
  /** Incremented whenever bodies are added, removed or replaced wholesale. */
  structureVersion: 0,
  lastHierarchyAt: 0,
  /** Set when a new system is loaded so the camera re-frames it. */
  reframe: true,

  refreshHierarchy() {
    this.hierarchy = computeHierarchy(world)
    const n = world.count
    const light = new Int32Array(n).fill(-1)
    for (let i = 0; i < n; i++) {
      let j = i
      let guard = 0
      while (j >= 0 && guard++ < 64) {
        if (world.kind[j] === Kind.Star) {
          light[i] = j
          break
        }
        j = this.hierarchy.parent[j]
      }
    }
    this.light = light
    tuneTrailIntervals()
  },

  /** Called whenever the body set changes outside of physics. */
  structureChanged() {
    this.structureVersion++
    trails.prune(world)
    this.refreshHierarchy()
    const ui = useUI.getState()
    if (ui.selectedId !== null && !world.has(ui.selectedId)) ui.select(null)
    if (ui.focusId !== null && !world.has(ui.focusId)) ui.focus(null)
    ui.bumpTick()
  },

  /** Advance the simulation for one rendered frame. */
  frame(realDt: number) {
    const ui = useUI.getState()
    world.collisions = ui.settings.collisions
    const placingPause = ui.settings.pauseWhilePlacing && ui.tool !== 'select'
    if (ui.playing && !ui.editing && !placingPause && world.count > 0) {
      const dt = Math.min(realDt, 0.1) * ui.speed
      const res = world.advance(dt, PAIR_BUDGET)
      ui.setSimSlowed(res.limited)
    } else {
      ui.setSimSlowed(false)
    }
    const now = performance.now()
    if (now - this.lastHierarchyAt > 250) {
      this.lastHierarchyAt = now
      this.refreshHierarchy()
      ui.bumpTick()
    }
  },

  /** Advance by exactly one frame's worth of time (for the step button). */
  step() {
    const ui = useUI.getState()
    if (world.count === 0) return
    world.advance(ui.speed / 60, PAIR_BUDGET)
    this.refreshHierarchy()
    ui.bumpTick()
  },

  /** Add a body from a user action. Returns its id, or null at the body limit. */
  addBody(b: BodyInit): number | null {
    if (world.full) {
      useUI.getState().toast(`Body limit reached (${world.capacity}). Delete something first.`)
      return null
    }
    const id = world.add(b)
    this.structureChanged()
    return id
  },

  removeBody(id: number) {
    if (!world.remove(id)) return
    trails.remove(id)
    this.structureChanged()
  },

  load(bodies: BodyInit[], time = 0) {
    world.load(bodies, time)
    trails.clear()
    this.bursts.length = 0
    const ui = useUI.getState()
    ui.select(null)
    ui.focus(null)
    this.reframe = true
    this.structureChanged()
  },

  loadPreset(id: string) {
    const p = presetById(id)
    if (p) this.load(p.build())
  },
}

function tuneTrailIntervals() {
  const h = engine.hierarchy
  const n = world.count
  const intervals = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const parent = h.parent[i]
    let interval = 1
    const el = parent >= 0 ? elementsOf(world, i, parent) : null
    if (el && el.bound && Number.isFinite(el.period)) interval = el.period / (TRAIL_LEN - 10)
    else if (el && el.speed > 0) interval = el.distance / el.speed / 60
    intervals[i] = Math.min(50, Math.max(1e-4, interval))
  }
  // The focused body is the reference frame for every trail, so sample it as densely as its
  // fastest child; otherwise moon loops drawn relative to it come out wobbly.
  const focusId = useUI.getState().focusId
  const fi = focusId !== null ? world.indexOf(focusId) : -1
  if (fi >= 0) {
    for (let i = 0; i < n; i++) if (h.parent[i] === fi) intervals[fi] = Math.min(intervals[fi], intervals[i])
    // ...and its parent as densely as the focus, so the parent's loop around it is smooth.
    const fp = h.parent[fi]
    if (fp >= 0) intervals[fp] = Math.min(intervals[fp], intervals[fi])
  }
  for (let i = 0; i < n; i++) trails.setInterval(world.ids[i], intervals[i])
}

world.onSubstep = (w) => trails.sample(w)
world.onMerge = (e: MergeEvent) => {
  trails.remove(e.absorbedId)
  engine.bursts.push({ survivorId: e.survivorId, pos: e.pos, radius: e.radius, start: performance.now(), seed: Math.random() })
  engine.structureVersion++
  engine.refreshHierarchy()
  const ui = useUI.getState()
  if (ui.selectedId === e.absorbedId) ui.select(e.survivorId)
  if (ui.focusId === e.absorbedId) ui.focus(e.survivorId)
  let text = `${e.survivorName} absorbed ${e.absorbedName}`
  if (e.promoted) text += e.kind === Kind.BlackHole ? ' and collapsed into a black hole' : ' and ignited into a star'
  ui.toast(text)
}

/** A comfortable viewing radius: the 60th-percentile body distance from the centre of mass. */
export function systemExtent(): number {
  const c = world.centerOfMass()
  const d: number[] = []
  for (let i = 0; i < world.count; i++) {
    const dx = world.pos[i * 3] - c[0]
    const dy = world.pos[i * 3 + 1] - c[1]
    const dz = world.pos[i * 3 + 2] - c[2]
    const r = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (r > 0) d.push(r)
  }
  if (d.length === 0) return 5
  d.sort((a, b) => a - b)
  return d[Math.min(d.length - 1, Math.floor(d.length * 0.6))]
}

// The engine holds the live simulation; hot-swapping it would leave components pointing at a
// stale world, so changes to it trigger a full page reload in development.
if (import.meta.hot) import.meta.hot.accept(() => location.reload())
