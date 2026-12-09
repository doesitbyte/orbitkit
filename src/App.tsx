import { useEffect } from 'react'
import { engine } from './engine'
import { LabelLayer } from './render/Labels'
import { Scene } from './render/Scene'
import { useUI } from './store/ui'
import { TimeBar } from './ui/TimeBar'
import { useKeyboard } from './ui/useKeyboard'
import './ui/ui.css'

export default function App() {
  const tool = useUI((s) => s.tool)
  const uiHidden = useUI((s) => s.uiHidden)
  useKeyboard()

  useEffect(() => {
    engine.loadPreset('solar')
  }, [])

  return (
    <div className={`app tool-${tool}`}>
      <Scene />
      <LabelLayer />
      <div className={`ui-root${uiHidden ? ' hidden' : ''}`}>
        <TimeBar />
      </div>
    </div>
  )
}
