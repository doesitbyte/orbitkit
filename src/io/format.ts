import LZString from 'lz-string'
import { type BodyInit, KIND_ORDER, Kind, type RGB, type Vec3 } from '../sim/bodies'
import { MAX_BODIES } from '../sim/constants'
import type { World } from '../sim/world'

/**
 * Save format, versioned from day one so old files and links keep loading as features land.
 * Bump SAVE_VERSION and add a step to `migrate` whenever the shape changes.
 */
export const SAVE_VERSION = 1

const KIND_NAMES: Record<Kind, string> = {
  [Kind.Star]: 'star',
  [Kind.Planet]: 'planet',
  [Kind.Moon]: 'moon',
  [Kind.Asteroid]: 'asteroid',
  [Kind.BlackHole]: 'black-hole',
}
const KIND_BY_NAME = Object.fromEntries(Object.entries(KIND_NAMES).map(([k, v]) => [v, Number(k) as Kind]))

export interface SavedBody {
  name: string
  kind: string
  /** Solar masses. */
  mass: number
  /** AU. */
  radius: number
  color: string
  /** AU. */
  pos: Vec3
  /** AU per day. */
  vel: Vec3
}

export interface SaveView {
  /** Index into `bodies` of the followed body. */
  focus?: number
  /** Simulated days per second. */
  speed?: number
}

export interface SaveFile {
  app: 'orbitkit'
  version: number
  name?: string
  savedAt?: string
  /** Simulated days elapsed. */
  time: number
  bodies: SavedBody[]
  view?: SaveView
}

export interface LoadedSystem {
  bodies: BodyInit[]
  time: number
  view: SaveView
  name?: string
}

export class SaveError extends Error {}

const toHex = (c: RGB) =>
  `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`

function fromHex(h: unknown): RGB {
  if (typeof h !== 'string' || !/^#[0-9a-f]{6}$/i.test(h)) return [0.8, 0.8, 0.8]
  return [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]
}

export function serialize(world: World, view: SaveView = {}, name?: string): SaveFile {
  const bodies: SavedBody[] = []
  for (let i = 0; i < world.count; i++) {
    const b = world.bodyAt(i)
    bodies.push({ name: b.name, kind: KIND_NAMES[b.kind], mass: b.mass, radius: b.radius, color: toHex(b.color), pos: b.pos, vel: b.vel })
  }
  const file: SaveFile = { app: 'orbitkit', version: SAVE_VERSION, time: world.time, bodies, view }
  if (name) file.name = name
  return file
}

/** Upgrade older save shapes to the current one. */
function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  const version = typeof raw.version === 'number' ? raw.version : 0
  if (version > SAVE_VERSION) throw new SaveError('This system was saved by a newer version of orbitkit.')
  // Version 1 is the first format; future migrations go here, oldest first.
  return raw
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(isNum)

/** Validate and convert any parsed JSON into bodies the world can load. */
export function deserialize(data: unknown): LoadedSystem {
  if (!data || typeof data !== 'object') throw new SaveError('Not an orbitkit save file.')
  const raw = migrate(data as Record<string, unknown>)
  if (raw.app !== 'orbitkit' || !Array.isArray(raw.bodies)) throw new SaveError('Not an orbitkit save file.')
  if (raw.bodies.length > MAX_BODIES) throw new SaveError(`Too many bodies (${raw.bodies.length}, max ${MAX_BODIES}).`)
  const bodies: BodyInit[] = raw.bodies.map((b: unknown, i: number) => {
    const s = b as Partial<SavedBody>
    if (!s || !isNum(s.mass) || s.mass < 0 || !isNum(s.radius) || s.radius <= 0 || !isVec(s.pos) || !isVec(s.vel)) {
      throw new SaveError(`Body ${i + 1} is invalid.`)
    }
    const kind = typeof s.kind === 'string' && s.kind in KIND_BY_NAME ? KIND_BY_NAME[s.kind] : Kind.Planet
    return {
      name: typeof s.name === 'string' && s.name.trim() ? s.name.slice(0, 40) : `Body ${i + 1}`,
      kind,
      mass: s.mass,
      radius: s.radius,
      color: fromHex(s.color),
      pos: [...s.pos] as Vec3,
      vel: [...s.vel] as Vec3,
    }
  })
  const v = (raw.view ?? {}) as SaveView
  const view: SaveView = {}
  if (Number.isInteger(v.focus) && v.focus! >= 0 && v.focus! < bodies.length) view.focus = v.focus
  if (isNum(v.speed) && v.speed > 0) view.speed = v.speed
  return { bodies, time: isNum(raw.time) && raw.time >= 0 ? raw.time : 0, view, name: typeof raw.name === 'string' ? raw.name : undefined }
}

// ---- Share links --------------------------------------------------------------------------

/** Bodies above this don't fit comfortably in a link; suggest a file instead. */
export const SHARE_LIMIT = 300
const SIG = 10
const r = (v: number) => Number(v.toPrecision(SIG))

/**
 * Compact share payload: arrays instead of objects, 10 significant digits, then lz-string.
 * Lives in the URL fragment so it never reaches a server.
 */
export function toShareFragment(file: SaveFile): string {
  const compact = {
    a: 'ok',
    v: file.version,
    t: r(file.time),
    f: file.view?.focus ?? -1,
    s: file.view?.speed ? r(file.view.speed) : 0,
    b: file.bodies.map((b) => [b.name, KIND_ORDER.indexOf(KIND_BY_NAME[b.kind]), r(b.mass), r(b.radius), b.color.slice(1), ...b.pos.map(r), ...b.vel.map(r)]),
  }
  return `s=${LZString.compressToEncodedURIComponent(JSON.stringify(compact))}`
}

export function fromShareFragment(fragment: string): LoadedSystem {
  const m = /(?:^|[#&])s=([^&]+)/.exec(fragment)
  if (!m) throw new SaveError('No system in this link.')
  const json = LZString.decompressFromEncodedURIComponent(m[1])
  if (!json) throw new SaveError('This share link is damaged.')
  let c: { a?: string; v?: number; t?: number; f?: number; s?: number; b?: unknown[] }
  try {
    c = JSON.parse(json)
  } catch {
    throw new SaveError('This share link is damaged.')
  }
  if (c.a !== 'ok' || !Array.isArray(c.b)) throw new SaveError('This share link is damaged.')
  const file: SaveFile = {
    app: 'orbitkit',
    version: c.v ?? 1,
    time: c.t ?? 0,
    view: { ...(c.f !== undefined && c.f >= 0 ? { focus: c.f } : {}), ...(c.s ? { speed: c.s } : {}) },
    bodies: c.b.map((row) => {
      const a = row as [string, number, number, number, string, number, number, number, number, number, number]
      return {
        name: a[0],
        kind: KIND_NAMES[KIND_ORDER[a[1]] ?? Kind.Planet],
        mass: a[2],
        radius: a[3],
        color: `#${a[4]}`,
        pos: [a[5], a[6], a[7]],
        vel: [a[8], a[9], a[10]],
      }
    }),
  }
  return deserialize(file)
}
