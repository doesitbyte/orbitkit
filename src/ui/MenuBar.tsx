import { engine } from '../engine'
import { confirmReplace } from '../io/session'
import { useUI } from '../store/ui'
import { openShare } from './Modals'

export function MenuBar() {
  const ui = useUI.getState()
  return (
    <div className="panel menubar" role="menubar">
      <span className="brand">orbitkit</span>
      <button onClick={() => ui.setModal({ kind: 'presets' })}>Presets</button>
      <button onClick={() => ui.setModal({ kind: 'saves' })}>Saves</button>
      <button onClick={openShare}>Share</button>
      <button className="danger" onClick={() => confirmReplace('Clear everything', () => engine.load([]))}>
        Clear
      </button>
      <button onClick={() => ui.setModal({ kind: 'settings' })} aria-label="Settings" title="Settings">
        ⚙
      </button>
      <button onClick={() => ui.setShowShortcuts(true)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">
        ?
      </button>
    </div>
  )
}
