import { create } from 'zustand'
import { Kind } from '../sim/bodies'

export type Tool = 'select' | 'place' | 'launch'
export type TrailMode = 'all' | 'selected' | 'off'
export type Units = 'friendly' | 'si'

export interface Settings {
  /** 0 = true scale, 1 = maximum exaggeration. */
  sizeScale: number
  /** Bodies never shrink below this many pixels in radius. */
  minPixels: number
  labels: boolean
  trails: TrailMode
  bloom: boolean
  shadows: boolean
  starfield: boolean
  pauseWhilePlacing: boolean
  followRotation: boolean
  collisions: boolean
  units: Units
}

export const DEFAULT_SETTINGS: Settings = {
  sizeScale: 0.8,
  minPixels: 2.5,
  labels: true,
  trails: 'all',
  bloom: true,
  shadows: true,
  starfield: true,
  pauseWhilePlacing: false,
  followRotation: false,
  collisions: true,
  units: 'friendly',
}

export interface Toast {
  id: number
  text: string
}

export type Modal =
  | { kind: 'confirm'; title: string; body: string; confirmLabel: string; onConfirm: () => void }
  | { kind: 'settings' }
  | { kind: 'saves' }
  | { kind: 'presets' }
  | { kind: 'share'; url: string | null; tooBig: boolean }
  | null

export const MIN_SPEED = 0.01
export const MAX_SPEED = 3652.5
export const DEFAULT_SPEED = 20

interface UIState {
  playing: boolean
  /** Simulated days per real second. */
  speed: number
  /** Set while an inspector field is being edited: the sim pauses. */
  editing: boolean
  tool: Tool
  placeKind: Kind
  autoOrbit: boolean
  prograde: boolean
  selectedId: number | null
  focusId: number | null
  settings: Settings
  /** Bumped a few times a second so panels re-read the world. */
  tick: number
  simSlowed: boolean
  toasts: Toast[]
  modal: Modal
  uiHidden: boolean
  showShortcuts: boolean
  showHint: boolean

  setPlaying: (v: boolean) => void
  togglePlaying: () => void
  setSpeed: (v: number) => void
  setEditing: (v: boolean) => void
  setTool: (t: Tool) => void
  setPlaceKind: (k: Kind) => void
  setAutoOrbit: (v: boolean) => void
  setPrograde: (v: boolean) => void
  select: (id: number | null) => void
  focus: (id: number | null) => void
  updateSettings: (patch: Partial<Settings>) => void
  bumpTick: () => void
  setSimSlowed: (v: boolean) => void
  toast: (text: string) => void
  dismissToast: (id: number) => void
  setModal: (m: Modal) => void
  setUiHidden: (v: boolean) => void
  setShowShortcuts: (v: boolean) => void
  setShowHint: (v: boolean) => void
}

let toastId = 1

export const useUI = create<UIState>((set, get) => ({
  playing: true,
  speed: DEFAULT_SPEED,
  editing: false,
  tool: 'select',
  placeKind: Kind.Planet,
  autoOrbit: true,
  prograde: true,
  selectedId: null,
  focusId: null,
  settings: { ...DEFAULT_SETTINGS },
  tick: 0,
  simSlowed: false,
  toasts: [],
  modal: null,
  uiHidden: false,
  showShortcuts: false,
  showHint: false,

  setPlaying: (playing) => set({ playing }),
  togglePlaying: () => set({ playing: !get().playing }),
  setSpeed: (v) => set({ speed: Math.min(MAX_SPEED, Math.max(MIN_SPEED, v)) }),
  setEditing: (editing) => set({ editing }),
  setTool: (tool) => set({ tool }),
  setPlaceKind: (placeKind) => set({ placeKind }),
  setAutoOrbit: (autoOrbit) => set({ autoOrbit }),
  setPrograde: (prograde) => set({ prograde }),
  select: (selectedId) => set({ selectedId }),
  focus: (focusId) => set({ focusId }),
  updateSettings: (patch) => set({ settings: { ...get().settings, ...patch } }),
  bumpTick: () => set({ tick: get().tick + 1 }),
  setSimSlowed: (simSlowed) => {
    if (get().simSlowed !== simSlowed) set({ simSlowed })
  },
  toast: (text) => {
    const id = toastId++
    set({ toasts: [...get().toasts.slice(-4), { id, text }] })
    setTimeout(() => get().dismissToast(id), 3500)
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  setModal: (modal) => set({ modal }),
  setUiHidden: (uiHidden) => set({ uiHidden }),
  setShowShortcuts: (showShortcuts) => set({ showShortcuts }),
  setShowHint: (showHint) => set({ showHint }),
}))
