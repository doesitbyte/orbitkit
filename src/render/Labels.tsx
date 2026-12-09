import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { engine, world } from '../engine'
import { Kind } from '../sim/bodies'
import { useUI } from '../store/ui'
import { frameState } from './frameState'

let container: HTMLDivElement | null = null

/** The DOM layer labels are drawn into; sits above the canvas. */
export function LabelLayer() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    container = ref.current
    return () => {
      container = null
    }
  }, [])
  return <div ref={ref} className="label-layer" />
}

const MAX_LABELS = 120
const v = new THREE.Vector3()

/** Projects bodies to the screen each frame and positions a pool of label elements. */
export function LabelUpdater() {
  const camera = useThree((s) => s.camera)
  const pool = useRef<HTMLDivElement[]>([])
  const screen = useRef(new Float32Array(0))

  useFrame(() => {
    if (!container) return
    const ui = useUI.getState()
    const n = world.count
    if (screen.current.length < n * 3) screen.current = new Float32Array(world.capacity * 3)
    const scr = screen.current
    const w = frameState.viewportW
    const h = frameState.viewportH

    // Project every body once: x, y, and visibility flag.
    for (let i = 0; i < n; i++) {
      v.set(frameState.renderPos[i * 3], frameState.renderPos[i * 3 + 1], frameState.renderPos[i * 3 + 2])
      const dist = v.distanceTo(camera.position)
      v.project(camera)
      const onScreen = v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1
      scr[i * 3] = (v.x * 0.5 + 0.5) * w
      scr[i * 3 + 1] = (-v.y * 0.5 + 0.5) * h
      scr[i * 3 + 2] = onScreen ? frameState.drawR[i] / (frameState.unitsPerPixel * dist) : -1
    }

    let used = 0
    if (ui.settings.labels) {
      const parent = engine.hierarchy.parent
      for (let i = 0; i < n && used < MAX_LABELS; i++) {
        const rPx = scr[i * 3 + 2]
        if (rPx < 0) continue
        const id = world.ids[i]
        const k = world.kind[i]
        const important = id === ui.selectedId || id === ui.focusId
        let show = important || k === Kind.Star || k === Kind.BlackHole
        // Asteroids come in swarms: only label them in small systems.
        if (!show && k === Kind.Asteroid && n > 40) continue
        if (!show) {
          // Show smaller bodies once they're visibly separated from whatever they orbit.
          const p = i < parent.length ? parent[i] : -1
          if (p < 0 || p >= n || scr[p * 3 + 2] < 0) show = true
          else {
            const dx = scr[i * 3] - scr[p * 3]
            const dy = scr[i * 3 + 1] - scr[p * 3 + 1]
            const need = k === Kind.Planet ? 24 : 48
            show = dx * dx + dy * dy > need * need
          }
        }
        if (!show) continue
        let el = pool.current[used]
        if (!el) {
          el = document.createElement('div')
          el.className = 'label'
          container.appendChild(el)
          pool.current[used] = el
        }
        const name = world.names[i]
        if (el.textContent !== name) el.textContent = name
        el.style.display = 'block'
        el.style.transform = `translate(${scr[i * 3] + rPx + 5}px, ${scr[i * 3 + 1] - 7}px)`
        el.classList.toggle('important', important)
        used++
      }
    }
    for (let k = used; k < pool.current.length; k++) pool.current[k].style.display = 'none'
  })

  return null
}
