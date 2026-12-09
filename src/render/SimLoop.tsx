import { useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import type { ControlsLike } from './controls'
import { engine, systemExtent, world } from '../engine'
import type { Vec3 } from '../sim/bodies'
import { MAX_BODIES } from '../sim/constants'
import { useUI } from '../store/ui'
import { exaggerated, frameState } from './frameState'

const FLY_MS = 900
const exaggeratedScratch = new Float64Array(MAX_BODIES)
const cappedScratch = new Float64Array(MAX_BODIES)
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

interface Flight {
  from: Vec3
  start: number
  fromDist: number
  toDist: number | null
}

/**
 * Runs first every frame: advances physics, moves the floating origin to the focused body
 * (or the centre of mass), animates focus changes and computes per-body draw radii.
 */
export function SimLoop() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const controls = useThree((s) => s.controls) as unknown as ControlsLike | null
  const size = useThree((s) => s.size)
  const lastFocus = useRef<number | null>(null)
  const flight = useRef<Flight | null>(null)
  const prevRel = useRef<THREE.Vector3 | null>(null)

  useFrame((_, delta) => {
    engine.frame(delta)
    const ui = useUI.getState()
    const { settings } = ui

    // --- Focus target and floating origin -------------------------------------------------
    const fi = ui.focusId !== null ? world.indexOf(ui.focusId) : -1
    const target: Vec3 = fi >= 0 ? [world.pos[fi * 3], world.pos[fi * 3 + 1], world.pos[fi * 3 + 2]] : world.centerOfMass()

    if (ui.focusId !== lastFocus.current || engine.reframe) {
      engine.reframe = false
      const camDist = camera.position.length()
      flight.current = {
        from: [...engine.origin],
        start: performance.now(),
        fromDist: camDist,
        toDist: fi >= 0 ? null : systemExtent() * 2.5,
      }
      lastFocus.current = ui.focusId
      prevRel.current = null
    }

    let origin = target
    const f = flight.current
    if (f) {
      const t = Math.min(1, (performance.now() - f.start) / FLY_MS)
      const k = ease(t)
      origin = [
        f.from[0] + (target[0] - f.from[0]) * k,
        f.from[1] + (target[1] - f.from[1]) * k,
        f.from[2] + (target[2] - f.from[2]) * k,
      ]
      let toDist = f.toDist
      if (toDist === null && fi >= 0) toDist = Math.max(frameState.drawR[fi] * 14, 1e-5)
      if (toDist !== null && Number.isFinite(toDist) && toDist > 0) {
        camera.position.setLength(Math.exp(Math.log(f.fromDist) + (Math.log(toDist) - Math.log(f.fromDist)) * k))
      }
      if (t >= 1) flight.current = null
    }
    engine.origin = origin

    // --- Follow rotation: turn the camera with the focus body's orbit ---------------------
    if (settings.followRotation && fi >= 0 && !f) {
      const p = engine.hierarchy.parent[fi]
      if (p >= 0 && p < world.count) {
        const rel = new THREE.Vector3(
          world.pos[fi * 3] - world.pos[p * 3],
          world.pos[fi * 3 + 1] - world.pos[p * 3 + 1],
          world.pos[fi * 3 + 2] - world.pos[p * 3 + 2],
        ).normalize()
        if (prevRel.current) {
          const q = new THREE.Quaternion().setFromUnitVectors(prevRel.current, rel)
          camera.position.applyQuaternion(q)
        }
        prevRel.current = rel
      }
    } else {
      prevRel.current = null
    }

    // --- Render-space positions and draw radii --------------------------------------------
    const n = world.count
    const rp = frameState.renderPos
    for (let i = 0; i < n * 3; i += 3) {
      rp[i] = world.pos[i] - origin[0]
      rp[i + 1] = world.pos[i + 1] - origin[1]
      rp[i + 2] = world.pos[i + 2] - origin[2]
    }
    const fov = (camera.fov * Math.PI) / 180
    frameState.viewportW = size.width
    frameState.viewportH = size.height
    frameState.unitsPerPixel = (2 * Math.tan(fov / 2)) / size.height
    const cx = camera.position.x
    const cy = camera.position.y
    const cz = camera.position.z
    const ex = exaggeratedScratch
    const capped = cappedScratch
    for (let i = 0; i < n; i++) ex[i] = exaggerated(world.radius[i], settings.sizeScale)
    for (let i = 0; i < n; i++) {
      let r = ex[i]
      // Never let two neighbours overlap visually: split 60% of the gap by relative size.
      const j = world.nearestIdx[i]
      if (j >= 0 && j < n) {
        const cap = (0.6 * world.nearest[i] * ex[i]) / (ex[i] + ex[j])
        if (r > cap) r = Math.max(world.radius[i], cap)
      }
      capped[i] = r
    }
    // Keep size order within a family: a moon never looks bigger relative to its planet than
    // the exaggeration says it should (the planet may have been shrunk by a close neighbour).
    const parent = engine.hierarchy.parent
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n && i < parent.length; i++) {
        const p = parent[i]
        if (p < 0 || p >= n) continue
        const limit = (capped[p] * ex[i]) / ex[p]
        if (capped[i] > limit) capped[i] = Math.max(world.radius[i], limit)
      }
    }
    for (let i = 0; i < n; i++) {
      const dx = rp[i * 3] - cx
      const dy = rp[i * 3 + 1] - cy
      const dz = rp[i * 3 + 2] - cz
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
      const minR = settings.minPixels * frameState.unitsPerPixel * dist
      frameState.drawR[i] = Math.max(capped[i], minR)
    }

    // --- Clip planes follow the zoom level (log depth buffer handles the ratio) -----------
    const camDist = camera.position.length()
    const near = Math.max(1e-10, camDist * 1e-4)
    const far = Math.max(1e4, camDist * 1e6)
    if (Math.abs(camera.near - near) / near > 0.05 || camera.far !== far) {
      camera.near = near
      camera.far = far
      camera.updateProjectionMatrix()
    }
    if (controls) {
      controls.minDistance = 1e-7
      controls.maxDistance = 5e4
    }
  }, -2)

  return null
}
