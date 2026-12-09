import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { engine, trails, world } from '../engine'
import { MAX_BODIES } from '../sim/constants'
import { TRAIL_LEN, type Track, TrailStore } from '../sim/trails'
import { useUI } from '../store/ui'
import { frameState } from './frameState'

const MAX_VERTS = MAX_BODIES * TRAIL_LEN * 2

/**
 * All trails in one LineSegments draw call. Trails are drawn relative to the focused body's
 * own history, so a moon traces a loop around its planet instead of a wobbly line.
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
    const focusId = ui.focusId
    const focusTrack = focusId !== null ? trails.tracks.get(focusId) ?? null : null
    const fi = focusId !== null ? world.indexOf(focusId) : -1
    // Offset from the reference body's current absolute position to the render origin.
    const refNow =
      fi >= 0 ? [world.pos[fi * 3] - origin[0], world.pos[fi * 3 + 1] - origin[1], world.pos[fi * 3 + 2] - origin[2]] : null

    for (let i = 0; i < world.count; i++) {
      const id = world.ids[i]
      if (id === focusId) continue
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
      let cursor = 0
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
          if (refNow && focusTrack) {
            const t = tr.t[s]
            const res = interpolate(focusTrack, t, cursor)
            if (!res) continue
            cursor = res.cursor
            x = x - res.x + refNow[0]
            y = y - res.y + refNow[1]
            z = z - res.z + refNow[2]
          } else {
            x -= origin[0]
            y -= origin[1]
            z -= origin[2]
          }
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

const scratch = { x: 0, y: 0, z: 0, cursor: 0 }

/** Position of a track at time t; `cursor` lets sequential lookups walk forward cheaply. */
function interpolate(tr: Track, t: number, cursor: number) {
  if (tr.size === 0) return null
  const first = TrailStore.slot(tr, 0)
  if (t < tr.t[first]) return null
  let k = cursor
  while (k + 1 < tr.size && tr.t[TrailStore.slot(tr, k + 1)] <= t) k++
  const a = TrailStore.slot(tr, k)
  if (k + 1 >= tr.size) {
    scratch.x = tr.pos[a * 3]
    scratch.y = tr.pos[a * 3 + 1]
    scratch.z = tr.pos[a * 3 + 2]
  } else {
    const b = TrailStore.slot(tr, k + 1)
    const span = tr.t[b] - tr.t[a]
    const f = span > 0 ? (t - tr.t[a]) / span : 0
    scratch.x = tr.pos[a * 3] + (tr.pos[b * 3] - tr.pos[a * 3]) * f
    scratch.y = tr.pos[a * 3 + 1] + (tr.pos[b * 3 + 1] - tr.pos[a * 3 + 1]) * f
    scratch.z = tr.pos[a * 3 + 2] + (tr.pos[b * 3 + 2] - tr.pos[a * 3 + 2]) * f
  }
  scratch.cursor = k
  return scratch
}
