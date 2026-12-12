import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { engine, trails, world } from '../engine'
import { MAX_BODIES } from '../sim/constants'
import { TRAIL_LEN, TrailStore } from '../sim/trails'
import { useUI } from '../store/ui'
import { frameState } from './frameState'

const MAX_VERTS = MAX_BODIES * TRAIL_LEN * 2

/**
 * All trails in one LineSegments draw call. Trails are the bodies' true paths in the fixed
 * (centre-of-mass) frame: following a body moves the camera, never the shape of the orbits.
 */
export function Trails() {
  const { lines, pos, col } = useMemo(() => {
    const geometry = new THREE.BufferGeometry()
    const pos = new THREE.BufferAttribute(new Float32Array(MAX_VERTS * 3), 3)
    const col = new THREE.BufferAttribute(new Float32Array(MAX_VERTS * 3), 3)
    pos.setUsage(THREE.DynamicDrawUsage)
    col.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', pos)
    geometry.setAttribute('color', col)
    const material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const lines = new THREE.LineSegments(geometry, material)
    lines.frustumCulled = false
    return { lines, pos, col }
  }, [])

  useFrame(() => {
    const ui = useUI.getState()
    const mode = ui.settings.trails
    lines.visible = mode !== 'off'
    if (mode === 'off') return

    const P = pos.array as Float32Array
    const C = col.array as Float32Array
    let v = 0
    const origin = engine.origin

    for (let i = 0; i < world.count; i++) {
      const id = world.ids[i]
      if (mode === 'selected' && id !== ui.selectedId) continue
      const tr = trails.tracks.get(id)
      if (!tr || tr.size < 1) continue
      const r = world.color[i * 3]
      const g = world.color[i * 3 + 1]
      const b = world.color[i * 3 + 2]
      const bright = id === ui.selectedId ? 1 : 0.6

      let prevX = 0
      let prevY = 0
      let prevZ = 0
      let prevF = 0
      let have = false
      const total = tr.size + 1
      for (let k = 0; k < total; k++) {
        let x: number
        let y: number
        let z: number
        if (k < tr.size) {
          const s = TrailStore.slot(tr, k)
          x = tr.pos[s * 3]
          y = tr.pos[s * 3 + 1]
          z = tr.pos[s * 3 + 2]
          x -= origin[0]
          y -= origin[1]
          z -= origin[2]
        } else {
          // Close the gap to the body's current position.
          x = frameState.renderPos[i * 3]
          y = frameState.renderPos[i * 3 + 1]
          z = frameState.renderPos[i * 3 + 2]
        }
        const f = (k / (total - 1)) ** 1.5 * bright
        if (have && v + 2 <= MAX_VERTS) {
          P[v * 3] = prevX
          P[v * 3 + 1] = prevY
          P[v * 3 + 2] = prevZ
          C[v * 3] = r * prevF
          C[v * 3 + 1] = g * prevF
          C[v * 3 + 2] = b * prevF
          v++
          P[v * 3] = x
          P[v * 3 + 1] = y
          P[v * 3 + 2] = z
          C[v * 3] = r * f
          C[v * 3 + 1] = g * f
          C[v * 3 + 2] = b * f
          v++
        }
        prevX = x
        prevY = y
        prevZ = z
        prevF = f
        have = true
      }
    }
    lines.geometry.setDrawRange(0, v)
    pos.needsUpdate = true
    col.needsUpdate = true
    pos.clearUpdateRanges()
    pos.addUpdateRange(0, v * 3)
    col.clearUpdateRanges()
    col.addUpdateRange(0, v * 3)
  })

  return <primitive object={lines} />
}
