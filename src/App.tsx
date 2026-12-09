import { useEffect } from 'react'
import { engine } from './engine'
import { LabelLayer } from './render/Labels'
import { Scene } from './render/Scene'

export default function App() {
  useEffect(() => {
    engine.loadPreset('solar')
  }, [])

  return (
    <div className="app">
      <Scene />
      <LabelLayer />
    </div>
  )
}
