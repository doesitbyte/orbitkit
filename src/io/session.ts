import { engine, world } from '../engine'
import { DEFAULT_SETTINGS, type Settings, useUI } from '../store/ui'
import { type LoadedSystem, type SaveFile, SaveError, deserialize, fromShareFragment, serialize } from './format'

const KEY_AUTOSAVE = 'orbitkit:autosave'
const KEY_SAVES = 'orbitkit:saves'
const KEY_SETTINGS = 'orbitkit:settings'
const KEY_HINT = 'orbitkit:hint-dismissed'

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

function currentView() {
  const ui = useUI.getState()
  const focus = ui.focusId !== null ? world.indexOf(ui.focusId) : -1
  return { ...(focus >= 0 ? { focus } : {}), speed: ui.speed }
}

export function snapshot(name?: string): SaveFile {
  return serialize(world, currentView(), name)
}

/** Replace the live system with a loaded one, restoring its view. */
export function applySystem(sys: LoadedSystem) {
  engine.load(sys.bodies, sys.time)
  const ui = useUI.getState()
  if (sys.view.speed) ui.setSpeed(sys.view.speed)
  if (sys.view.focus !== undefined && sys.view.focus < world.count) {
    const id = world.ids[sys.view.focus]
    ui.select(id)
    ui.focus(id)
  }
}

/**
 * Ask before replacing a non-empty system (there's no undo). Runs `action` straight away when
 * there's nothing to lose.
 */
export function confirmReplace(what: string, action: () => void) {
  if (world.count === 0) return action()
  useUI.getState().setModal({
    kind: 'confirm',
    title: `${what}?`,
    body: 'This replaces everything in the current system. Use Quicksave (K) or Saves first if you want to keep it.',
    confirmLabel: what,
    onConfirm: action,
  })
}

// ---- Named saves ----------------------------------------------------------------------------

export function listSaves(): SaveFile[] {
  const all = read<Record<string, SaveFile>>(KEY_SAVES) ?? {}
  return Object.values(all).sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''))
}

export function saveNamed(name: string): boolean {
  const all = read<Record<string, SaveFile>>(KEY_SAVES) ?? {}
  all[name] = { ...snapshot(name), savedAt: new Date().toISOString() }
  return write(KEY_SAVES, all)
}

export function deleteSave(name: string) {
  const all = read<Record<string, SaveFile>>(KEY_SAVES) ?? {}
  delete all[name]
  write(KEY_SAVES, all)
}

export function loadSave(file: SaveFile) {
  applySystem(deserialize(file))
}

// ---- Files ------------------------------------------------------------------------------------

export function exportFile() {
  const file = { ...snapshot(), savedAt: new Date().toISOString() }
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `orbitkit-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function importFile(file: File): Promise<LoadedSystem> {
  if (file.size > 5_000_000) throw new SaveError('That file is too large to be an orbitkit save.')
  let data: unknown
  try {
    data = JSON.parse(await file.text())
  } catch {
    throw new SaveError('That file is not valid JSON.')
  }
  return deserialize(data)
}

// ---- Quicksave (in memory) -------------------------------------------------------------------

let quick: SaveFile | null = null

export function quicksave() {
  quick = snapshot()
  useUI.getState().toast('Quicksaved. Shift+K to return here.')
}

export function quickload() {
  if (!quick) {
    useUI.getState().toast('No quicksave yet. Press K to make one.')
    return
  }
  applySystem(deserialize(quick))
  useUI.getState().toast('Quickloaded.')
}

// ---- Autosave & boot -------------------------------------------------------------------------

export function autosave() {
  write(KEY_AUTOSAVE, snapshot())
}

let autosaveTimer: number | null = null

export function startAutosave() {
  if (autosaveTimer !== null) return
  autosaveTimer = window.setInterval(autosave, 5000)
  window.addEventListener('beforeunload', autosave)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') autosave()
  })
}

/**
 * First load: a share link wins, then the autosave, then the Solar System with the hint card.
 */
export function boot() {
  const ui = useUI.getState()
  if (location.hash.includes('s=')) {
    try {
      applySystem(fromShareFragment(location.hash))
      ui.toast('Loaded a shared system.')
      history.replaceState(null, '', location.pathname + location.search)
      return
    } catch (e) {
      ui.toast(e instanceof SaveError ? e.message : 'Could not load that link.')
      history.replaceState(null, '', location.pathname + location.search)
    }
  }
  const saved = read<SaveFile>(KEY_AUTOSAVE)
  if (saved) {
    try {
      applySystem(deserialize(saved))
      return
    } catch {
      // Fall through to a fresh start if the autosave is unreadable.
    }
  }
  engine.loadPreset('solar')
  if (!read<boolean>(KEY_HINT)) ui.setShowHint(true)
}

export function dismissHint() {
  write(KEY_HINT, true)
  useUI.getState().setShowHint(false)
}

// ---- Settings ---------------------------------------------------------------------------------

export function loadSettings() {
  const s = read<Partial<Settings>>(KEY_SETTINGS)
  if (!s) return
  const clean: Partial<Settings> = {}
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    if (k in s && typeof s[k] === typeof DEFAULT_SETTINGS[k]) (clean as Record<string, unknown>)[k] = s[k]
  }
  useUI.getState().updateSettings(clean)
}

export function persistSettings() {
  return useUI.subscribe((state, prev) => {
    if (state.settings !== prev.settings) write(KEY_SETTINGS, state.settings)
  })
}
