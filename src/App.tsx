import { useEffect } from 'react'
import { boot, loadSettings, persistSettings, quickload, quicksave, startAutosave } from './io/session'
import { LabelLayer } from './render/Labels'
import { Scene } from './render/Scene'
import { useUI } from './store/ui'
import { BodyList } from './ui/BodyList'
import { Inspector } from './ui/Inspector'
import { LaunchHud } from './ui/LaunchHud'
import { MenuBar } from './ui/MenuBar'
import { Modals } from './ui/Modals'
import { HintCard, ShortcutsOverlay, Toasts } from './ui/Overlays'
import { TimeBar } from './ui/TimeBar'
import { Toolbar, useBuildKeys } from './ui/Toolbar'
import { registerKeyHandler, useKeyboard } from './ui/useKeyboard'
import './ui/ui.css'

export default function App() {
  const tool = useUI((s) => s.tool)
  const uiHidden = useUI((s) => s.uiHidden)
  useKeyboard()
  useBuildKeys()

  useEffect(() => {
    loadSettings()
    const unsub = persistSettings()
    boot()
    startAutosave()
    const unkey = registerKeyHandler((e) => {
      if (useUI.getState().modal) return false
      if (e.key === 'k') {
        quicksave()
        return true
      }
      if (e.key === 'K') {
        quickload()
        return true
      }
      return false
    })
    return () => {
      unsub()
      unkey()
    }
  }, [])

  return (
    <div className={`app tool-${tool}`}>
      <Scene />
      <LabelLayer />
      <LaunchHud />
      <div className={`ui-root${uiHidden ? ' hidden' : ''}`}>
        <MenuBar />
        <div className="left-col">
          <Toolbar />
          <BodyList />
        </div>
        <Inspector />
        <TimeBar />
        <HintCard />
        <Toasts />
        <Modals />
        <ShortcutsOverlay />
      </div>
    </div>
  )
}
