import { useEffect } from 'react'
import { engine } from './engine'
import { LabelLayer } from './render/Labels'
import { Scene } from './render/Scene'
import { useUI } from './store/ui'
import { BodyList } from './ui/BodyList'
import { Inspector } from './ui/Inspector'
import { LaunchHud } from './ui/LaunchHud'
import { TimeBar } from './ui/TimeBar'
import { Toolbar, useBuildKeys } from './ui/Toolbar'
import { useKeyboard } from './ui/useKeyboard'
import './ui/ui.css'

export default function App() {
  const tool = useUI((s) => s.tool)
  const uiHidden = useUI((s) => s.uiHidden)
  useKeyboard()
  useBuildKeys()

  useEffect(() => {
    engine.loadPreset('solar')
  }, [])

  return (
    <div className={`app tool-${tool}`}>
      <Scene />
      <LabelLayer />
      <LaunchHud />
      <div className={`ui-root${uiHidden ? ' hidden' : ''}`}>
        <div className="left-col">
          <Toolbar />
          <BodyList />
        </div>
        <Inspector />
        <TimeBar />
      </div>
    </div>
  )
}
