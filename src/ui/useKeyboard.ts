import { useEffect } from 'react'
import { engine } from '../engine'
import { useUI } from '../store/ui'

export type KeyHandler = (e: KeyboardEvent) => boolean

/** Extra handlers registered by tools (checked before the global shortcuts). */
const extra = new Set<KeyHandler>()
export function registerKeyHandler(h: KeyHandler) {
  extra.add(h)
  return () => {
    extra.delete(h)
  }
}

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

export function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return
      for (const h of extra) if (h(e)) return e.preventDefault()
      const ui = useUI.getState()
      if (ui.modal && e.key !== 'Escape') return
      let handled = true
      switch (e.key) {
        case ' ':
          ui.togglePlaying()
          break
        case '.':
          if (!ui.playing) engine.step()
          break
        case '[':
          ui.setSpeed(ui.speed / 2)
          break
        case ']':
          ui.setSpeed(ui.speed * 2)
          break
        case 'f':
        case 'F':
          if (ui.selectedId !== null) ui.focus(ui.selectedId)
          break
        case 'h':
        case 'H':
          ui.setUiHidden(!ui.uiHidden)
          break
        case 'l':
        case 'L':
          ui.updateSettings({ labels: !ui.settings.labels })
          break
        case 't':
        case 'T': {
          const order = ['all', 'selected', 'off'] as const
          const next = order[(order.indexOf(ui.settings.trails) + 1) % order.length]
          ui.updateSettings({ trails: next })
          ui.toast(`Trails: ${next === 'all' ? 'all bodies' : next === 'selected' ? 'selected only' : 'off'}`)
          break
        }
        case '?':
          ui.setShowShortcuts(!ui.showShortcuts)
          break
        case 'Escape':
          if (ui.uiHidden) ui.setUiHidden(false)
          else if (ui.modal) ui.setModal(null)
          else if (ui.showShortcuts) ui.setShowShortcuts(false)
          else if (ui.tool !== 'select') ui.setTool('select')
          else if (ui.focusId !== null) ui.focus(null)
          else ui.select(null)
          break
        default:
          handled = false
      }
      if (handled) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
