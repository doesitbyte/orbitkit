import { dismissHint } from '../io/session'
import { useUI } from '../store/ui'

export function Toasts() {
  const toasts = useUI((s) => s.toasts)
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="panel toast">
          {t.text}
        </div>
      ))}
    </div>
  )
}

export function HintCard() {
  const show = useUI((s) => s.showHint)
  if (!show) return null
  return (
    <div className="panel hint-card">
      <button className="close" onClick={dismissHint} aria-label="Dismiss">
        ✕
      </button>
      <h3>Welcome to orbitkit</h3>
      <div>
        Press <kbd>2</kbd> and click to place a planet.
        <br />
        Press <kbd>3</kbd> and drag to throw one.
        <br />
        Double-click anything to follow it.
        <br />
        <kbd>?</kbd> shows every shortcut.
      </div>
    </div>
  )
}

const SHORTCUTS: [string, string][] = [
  ['Space', 'Play / pause'],
  ['.', 'Step one frame (while paused)'],
  ['[  ]', 'Slower / faster'],
  ['1 2 3', 'Select / Place / Launch tool'],
  ['Tab', 'Cycle body type (Shift+Tab backwards)'],
  ['A', 'Toggle auto-orbit'],
  ['R', 'Flip orbit direction'],
  ['Shift + move', 'Lift the body off the build plane'],
  ['F', 'Follow the selected body'],
  ['Esc', 'Cancel tool / stop following / deselect'],
  ['Del', 'Delete the selected body'],
  ['T', 'Trails: all / selected / off'],
  ['L', 'Toggle labels'],
  ['H', 'Hide all UI'],
  ['K / Shift+K', 'Quicksave / quickload'],
  ['?', 'This list'],
]

const MOUSE: [string, string][] = [
  ['Click', 'Select a body'],
  ['Double-click', 'Follow a body'],
  ['Drag', 'Rotate the camera (Select tool)'],
  ['Right-drag', 'Pan (Select) / rotate (Place, Launch)'],
  ['Scroll', 'Zoom'],
]

export function ShortcutsOverlay() {
  const show = useUI((s) => s.showShortcuts)
  if (!show) return null
  const close = () => useUI.getState().setShowShortcuts(false)
  return (
    <div className="overlay" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="panel modal" role="dialog" aria-label="Keyboard shortcuts">
        <h2>Shortcuts</h2>
        <div className="shortcut-grid">
          {SHORTCUTS.map(([k, d]) => (
            <Row key={k} k={k} d={d} />
          ))}
        </div>
        <div className="section-title">Mouse</div>
        <div className="shortcut-grid">
          {MOUSE.map(([k, d]) => (
            <Row key={k} k={k} d={d} />
          ))}
        </div>
        <div className="actions">
          <button onClick={close}>Close</button>
        </div>
      </div>
    </div>
  )
}

function Row({ k, d }: { k: string; d: string }) {
  return (
    <>
      <kbd style={{ justifySelf: 'start' }}>{k}</kbd>
      <span>{d}</span>
    </>
  )
}
