import { useEffect } from 'react'
import { engine, world } from '../engine'
import { KIND_LABEL, KIND_ORDER, Kind } from '../sim/bodies'
import { type Tool, useUI } from '../store/ui'
import { registerKeyHandler } from './useKeyboard'

const KIND_SWATCH: Record<Kind, string> = {
  [Kind.Star]: '#ffd890',
  [Kind.Planet]: '#6f9cff',
  [Kind.Moon]: '#c7c7cc',
  [Kind.Asteroid]: '#9a8c80',
  [Kind.BlackHole]: '#000000',
}

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Select', key: '1' },
  { id: 'place', label: 'Place', key: '2' },
  { id: 'launch', label: 'Launch', key: '3' },
]

const HELP: Record<Tool, string> = {
  select: 'Click a body to inspect it, double-click to follow it. Drag to orbit the camera, right-drag to pan, scroll to zoom.',
  place: 'Click on the grid to place. Hold Shift and move the mouse to lift it off the plane. Right-drag rotates the camera.',
  launch: 'Press on the grid and drag to set the launch velocity; release to throw. The line shows where it will go.',
}

export function Toolbar() {
  const tool = useUI((s) => s.tool)
  const placeKind = useUI((s) => s.placeKind)
  const autoOrbit = useUI((s) => s.autoOrbit)
  const prograde = useUI((s) => s.prograde)
  useUI((s) => s.tick)
  const ui = useUI.getState()

  return (
    <div className="panel toolbar">
      <div className="toolbar-row" role="toolbar" aria-label="Tools">
        {TOOLS.map((t) => (
          <button key={t.id} className={tool === t.id ? 'active' : ''} onClick={() => ui.setTool(t.id)} title={`${t.label} (${t.key})`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="section-title">
        <span>Body type</span>
        <kbd>Tab</kbd>
      </div>
      <div className="kind-grid">
        {KIND_ORDER.map((k) => (
          <button
            key={k}
            className={placeKind === k ? 'active' : ''}
            onClick={() => {
              ui.setPlaceKind(k)
              if (ui.tool === 'select') ui.setTool('place')
            }}
          >
            <span className="swatch" style={{ background: KIND_SWATCH[k], boxShadow: k === Kind.BlackHole ? '0 0 0 2px #ff9a40' : undefined }} />
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>

      <div className="toggle-row">
        <label title="Give placed bodies a circular orbit around whatever dominates gravity there (A)">
          <input type="checkbox" checked={autoOrbit} onChange={(e) => ui.setAutoOrbit(e.target.checked)} />
          Auto-orbit <kbd>A</kbd>
        </label>
        <button onClick={() => ui.setPrograde(!prograde)} title="Orbit direction (R)" disabled={!autoOrbit}>
          {prograde ? '↺ Prograde' : '↻ Retrograde'}
        </button>
      </div>

      <div className="tool-help">{HELP[tool]}</div>
      <div className="section-title">
        <span>
          {world.count} / {world.capacity} bodies
        </span>
      </div>
    </div>
  )
}

/** Shortcuts for the building tools. */
export function useBuildKeys() {
  useEffect(
    () =>
      registerKeyHandler((e) => {
        const ui = useUI.getState()
        if (ui.modal) return false
        switch (e.key) {
          case '1':
            ui.setTool('select')
            return true
          case '2':
            ui.setTool('place')
            return true
          case '3':
            ui.setTool('launch')
            return true
          case 'Tab': {
            const i = KIND_ORDER.indexOf(ui.placeKind)
            const step = e.shiftKey ? KIND_ORDER.length - 1 : 1
            ui.setPlaceKind(KIND_ORDER[(i + step) % KIND_ORDER.length])
            return true
          }
          case 'a':
          case 'A':
            ui.setAutoOrbit(!ui.autoOrbit)
            return true
          case 'r':
          case 'R':
            ui.setPrograde(!ui.prograde)
            return true
          case 'Delete':
          case 'Backspace':
            if (ui.selectedId === null) return false
            engine.removeBody(ui.selectedId)
            return true
        }
        return false
      }),
    [],
  )
}
