import { type ReactNode, useRef, useState } from 'react'
import { engine, world } from '../engine'
import { SHARE_LIMIT, SaveError, toShareFragment } from '../io/format'
import {
  applySystem,
  confirmReplace,
  deleteSave,
  exportFile,
  importFile,
  listSaves,
  loadSave,
  saveNamed,
  snapshot,
} from '../io/session'
import { PRESETS } from '../presets'
import { useUI } from '../store/ui'
import { SettingsBody } from './Settings'

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="overlay" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}

export function Modals() {
  const modal = useUI((s) => s.modal)
  const close = () => useUI.getState().setModal(null)
  if (!modal) return null

  switch (modal.kind) {
    case 'confirm':
      return (
        <Modal title={modal.title} onClose={close}>
          <p>{modal.body}</p>
          <div className="actions">
            <button onClick={close}>Cancel</button>
            <button
              className="primary"
              autoFocus
              onClick={() => {
                close()
                modal.onConfirm()
              }}
            >
              {modal.confirmLabel}
            </button>
          </div>
        </Modal>
      )
    case 'presets':
      return (
        <Modal title="Load a preset" onClose={close}>
          <div className="list">
            {PRESETS.map((p) => (
              <div key={p.id} className="list-item">
                <div className="grow">
                  <div>{p.name}</div>
                  <div className="sub">{p.description}</div>
                </div>
                <button
                  onClick={() => {
                    close()
                    confirmReplace(`Load ${p.name}`, () => engine.loadPreset(p.id))
                  }}
                >
                  Load
                </button>
              </div>
            ))}
          </div>
          <div className="actions">
            <button onClick={close}>Close</button>
          </div>
        </Modal>
      )
    case 'saves':
      return <SavesModal onClose={close} />
    case 'share':
      return <ShareModal url={modal.url} tooBig={modal.tooBig} onClose={close} />
    case 'settings':
      return (
        <Modal title="Settings" onClose={close}>
          <SettingsBody />
          <div className="actions">
            <button onClick={close}>Done</button>
          </div>
        </Modal>
      )
  }
}

function SavesModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const [, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const saves = listSaves()
  const ui = useUI.getState()

  const save = () => {
    const n = name.trim() || `System ${saves.length + 1}`
    if (saveNamed(n)) {
      ui.toast(`Saved "${n}".`)
      setName('')
      setVersion((v) => v + 1)
    } else setError('Could not save: browser storage is full or unavailable. Try exporting a file instead.')
  }

  return (
    <Modal title="Saves" onClose={onClose}>
      <div className="button-row">
        <input
          type="text"
          placeholder="Name this system"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          style={{ flex: 2 }}
        />
        <button className="primary" onClick={save} disabled={world.count === 0}>
          Save current
        </button>
      </div>
      <div className="list">
        {saves.length === 0 && <p>No saves yet. Saves stay in this browser only.</p>}
        {saves.map((s) => (
          <div key={s.name} className="list-item">
            <div className="grow">
              <div>{s.name}</div>
              <div className="sub">
                {s.bodies.length} bodies · {s.savedAt ? new Date(s.savedAt).toLocaleString() : ''}
              </div>
            </div>
            <button
              onClick={() => {
                onClose()
                confirmReplace(`Load ${s.name}`, () => loadSave(s))
              }}
            >
              Load
            </button>
            <button
              className="danger"
              onClick={() =>
                ui.setModal({
                  kind: 'confirm',
                  title: `Delete "${s.name}"?`,
                  body: 'This save will be removed from this browser. It cannot be recovered.',
                  confirmLabel: 'Delete',
                  onConfirm: () => {
                    deleteSave(s.name!)
                    ui.setModal({ kind: 'saves' })
                  },
                })
              }
              aria-label={`Delete ${s.name}`}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <div className="button-row">
          <button onClick={exportFile} disabled={world.count === 0} title="Download the current system as a JSON file">
            Export file
          </button>
          <button onClick={() => fileInput.current?.click()} title="Load a system from a JSON file">
            Import file
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try {
                const sys = await importFile(f)
                onClose()
                confirmReplace('Import file', () => {
                  applySystem(sys)
                  ui.toast(`Imported ${sys.bodies.length} bodies.`)
                })
              } catch (err) {
                setError(err instanceof SaveError ? err.message : 'Could not read that file.')
              }
            }}
          />
        </div>
        <button onClick={onClose}>Close</button>
      </div>
    </Modal>
  )
}

function ShareModal({ url, tooBig, onClose }: { url: string | null; tooBig: boolean; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <Modal title="Share this system" onClose={onClose}>
      {tooBig ? (
        <p>
          This system has more than {SHARE_LIMIT} bodies, which makes for an unwieldy link. Export it as a file instead and
          share that.
        </p>
      ) : (
        <>
          <p>Anyone with this link sees exactly this system, camera focus and speed. Nothing is uploaded: it's all in the link.</p>
          <div className="share-url">{url}</div>
        </>
      )}
      <div className="actions">
        {tooBig ? (
          <button className="primary" onClick={exportFile}>
            Export file
          </button>
        ) : (
          <button
            className="primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url!)
                setCopied(true)
              } catch {
                setCopied(false)
              }
            }}
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
        )}
        <button onClick={onClose}>Close</button>
      </div>
    </Modal>
  )
}

export function openShare() {
  const ui = useUI.getState()
  if (world.count > SHARE_LIMIT) {
    ui.setModal({ kind: 'share', url: null, tooBig: true })
    return
  }
  const frag = toShareFragment(snapshot())
  ui.setModal({ kind: 'share', url: `${location.origin}${location.pathname}#${frag}`, tooBig: false })
}

