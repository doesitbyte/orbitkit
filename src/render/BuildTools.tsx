import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { engine, world } from '../engine'
import { type BodyInit, Kind, type Vec3, autoName, defaultsFor } from '../sim/bodies'
import { G } from '../sim/constants'
import {
  circularSpeed,
  circularVelocity,
  dominantBodyAt,
  elementsFrom,
  orbitNormal,
  posOf,
  systemNormal,
  velOf,
} from '../sim/orbit'
import { Ghost, type Prediction, predictPath } from '../sim/predict'
import { useUI } from '../store/ui'
import { launchHud } from '../ui/LaunchHud'
import { fmtSpeedKms } from '../ui/format'
import { registerKeyHandler } from '../ui/useKeyboard'
import { exaggerated, frameState } from './frameState'

interface Drag {
  parentId: number | null
  /** Anchor relative to the parent (absolute AU) so it rides along while time passes. */
  relAnchor: Vec3
  /** Current drag end in render space. */
  end: THREE.Vector3
  startX: number
  startY: number
  ghost: Ghost | null
}

/** Shared state between pointer handling and per-frame visuals. */
const build = {
  normal: new THREE.Vector3(0, 1, 0),
  /** Offset along the normal (AU), adjusted with Shift. */
  height: 0,
  shiftAnchorY: null as number | null,
  shiftStartHeight: 0,
  /** In-plane point under the cursor (render space). */
  base: null as THREE.Vector3 | null,
  drag: null as Drag | null,
  pointer: new THREE.Vector2(),
  pointerInside: false,
  lastNormalAt: 0,
}

const GHOST_STEPS = 1500
const GHOST_BUDGET_PER_FRAME = 250_000
const raycaster = new THREE.Raycaster()
const plane = new THREE.Plane()

/** The point being placed (render space), including the height offset. */
function hoverPoint(out: THREE.Vector3): THREE.Vector3 | null {
  if (!build.base) return null
  return out.copy(build.base).addScaledVector(build.normal, build.height)
}

function toAbs(p: THREE.Vector3): Vec3 {
  return [p.x + engine.origin[0], p.y + engine.origin[1], p.z + engine.origin[2]]
}

function parentFor(abs: Vec3, mass: number): number {
  if (world.count === 0) return -1
  return dominantBodyAt(world, abs, engine.hierarchy, mass)
}

/** Drag length (render units) → velocity (AU/day): half the distance to the parent = circular speed. */
function dragScale(parent: number, relAnchor: Vec3, camDist: number): number {
  if (parent < 0) return 0.02 / camDist
  const r = Math.hypot(relAnchor[0], relAnchor[1], relAnchor[2])
  return circularSpeed(world.mass[parent], r) / (0.5 * r)
}

function newBody(abs: Vec3, vel: Vec3): BodyInit {
  const ui = useUI.getState()
  const d = defaultsFor(ui.placeKind)
  return { name: autoName(ui.placeKind), kind: ui.placeKind, ...d, pos: abs, vel }
}

export function BuildTools() {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const tool = useUI((s) => s.tool)
  const active = tool !== 'select'

  // Reset transient state when leaving building modes.
  useEffect(() => {
    if (!active) {
      build.drag = null
      build.height = 0
      build.shiftAnchorY = null
    }
  }, [active])

  // --- Pointer handling ---------------------------------------------------------------
  useEffect(() => {
    const el = gl.domElement
    const tmp = new THREE.Vector3()

    const updatePointer = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      build.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      raycaster.setFromCamera(build.pointer, camera)
      if (e.shiftKey && !build.drag) {
        // Shift: move the body off the plane instead of across it.
        if (build.shiftAnchorY === null) {
          build.shiftAnchorY = e.clientY
          build.shiftStartHeight = build.height
        }
        const camDist = camera.position.length()
        build.height = build.shiftStartHeight + (build.shiftAnchorY - e.clientY) * frameState.unitsPerPixel * camDist
        return
      }
      build.shiftAnchorY = null
      if (build.drag) {
        // Drag on the plane through the anchor, parallel to the build plane.
        const anchor = hoverPoint(tmp)
        if (!anchor) return
        plane.setFromNormalAndCoplanarPoint(build.normal, anchor)
        const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3())
        if (hit) build.drag.end.copy(hit)
        return
      }
      plane.setFromNormalAndCoplanarPoint(build.normal, new THREE.Vector3(0, 0, 0))
      const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3())
      build.base = hit
    }

    const onMove = (e: PointerEvent) => {
      build.pointerInside = true
      if (useUI.getState().tool === 'select') return
      updatePointer(e)
    }
    const onLeave = () => {
      build.pointerInside = false
    }

    const onDown = (e: PointerEvent) => {
      const ui = useUI.getState()
      if (ui.tool === 'select' || e.button !== 0) return
      updatePointer(e)
      const p = hoverPoint(tmp)
      if (!p) return
      const abs = toAbs(p)
      if (ui.tool === 'place') {
        placeAt(abs)
        return
      }
      const d = defaultsFor(ui.placeKind)
      const parent = parentFor(abs, d.mass)
      build.drag = {
        parentId: parent >= 0 ? world.ids[parent] : null,
        relAnchor: parent >= 0 ? [abs[0] - world.pos[parent * 3], abs[1] - world.pos[parent * 3 + 1], abs[2] - world.pos[parent * 3 + 2]] : abs,
        end: p.clone(),
        startX: e.clientX,
        startY: e.clientY,
        ghost: null,
      }
      el.setPointerCapture(e.pointerId)
    }

    const onUp = (e: PointerEvent) => {
      const drag = build.drag
      if (!drag || e.button !== 0) return
      build.drag = null
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      const launch = currentLaunch(drag, camera.position.length())
      if (!launch) return
      const tiny = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4
      if (tiny) {
        placeAt(launch.pos)
        return
      }
      const id = engine.addBody(newBody(launch.pos, launch.vel))
      if (id !== null) useUI.getState().select(id)
      build.height = 0
    }

    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
    }
  }, [gl, camera])

  // --- Keys: Esc cancels a drag ------------------------------------------------------------
  useEffect(
    () =>
      registerKeyHandler((e) => {
        if (e.key === 'Escape' && build.drag) {
          build.drag = null
          return true
        }
        if (e.key === 'Escape' && build.height !== 0) {
          build.height = 0
          return true
        }
        return false
      }),
    [],
  )

  return active ? <BuildVisuals /> : null
}

/** Place a body at an absolute point: circular orbit with auto-orbit, else co-moving with its parent. */
function placeAt(abs: Vec3) {
  const ui = useUI.getState()
  const d = defaultsFor(ui.placeKind)
  const parent = parentFor(abs, d.mass)
  let vel: Vec3 = [0, 0, 0]
  if (parent >= 0) {
    const n = build.normal
    vel = ui.autoOrbit ? circularVelocity(world, parent, abs, [n.x, n.y, n.z], ui.prograde, d.mass) : velOf(world, parent)
  }
  const id = engine.addBody(newBody(abs, vel))
  if (id !== null) ui.select(id)
  build.height = 0
}

/** Launch position and velocity (absolute) for the current drag. */
function currentLaunch(drag: Drag, camDist: number): { pos: Vec3; vel: Vec3; rel: Vec3; relVel: Vec3; parent: number } | null {
  const parent = drag.parentId !== null ? world.indexOf(drag.parentId) : -1
  if (drag.parentId !== null && parent < 0) return null
  const ppos: Vec3 = parent >= 0 ? posOf(world, parent) : [0, 0, 0]
  const pvel: Vec3 = parent >= 0 ? velOf(world, parent) : [0, 0, 0]
  const pos: Vec3 = [ppos[0] + drag.relAnchor[0], ppos[1] + drag.relAnchor[1], ppos[2] + drag.relAnchor[2]]
  // The anchor rides with the parent; the drag vector is what the user drew on screen.
  const dv = drag.end.clone().sub(hoverAnchorRender(drag))
  const k = dragScale(parent, drag.relAnchor, camDist)
  const relVel: Vec3 = [dv.x * k, dv.y * k, dv.z * k]
  return { pos, vel: [pvel[0] + relVel[0], pvel[1] + relVel[1], pvel[2] + relVel[2]], rel: drag.relAnchor, relVel, parent }
}

/** Render-space anchor of a drag as it was drawn (relative to the plane, not the moving parent). */
function hoverAnchorRender(drag: Drag): THREE.Vector3 {
  const parent = drag.parentId !== null ? world.indexOf(drag.parentId) : -1
  if (parent < 0) return new THREE.Vector3(drag.relAnchor[0] - engine.origin[0], drag.relAnchor[1] - engine.origin[1], drag.relAnchor[2] - engine.origin[2])
  return new THREE.Vector3(
    world.pos[parent * 3] + drag.relAnchor[0] - engine.origin[0],
    world.pos[parent * 3 + 1] + drag.relAnchor[1] - engine.origin[1],
    world.pos[parent * 3 + 2] + drag.relAnchor[2] - engine.origin[2],
  )
}

// ---------------------------------------------------------------------------------------
// Visuals
// ---------------------------------------------------------------------------------------

const gridVertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
  }
`

const gridFragment = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform float uSpacing;
  uniform float uFade;
  uniform float uExtent;
  varying vec2 vPos;
  float gridLine(vec2 p, float spacing) {
    vec2 g = abs(fract(p / spacing - 0.5) - 0.5) / fwidth(p / spacing);
    return 1.0 - min(min(g.x, g.y), 1.0);
  }
  void main() {
    #include <logdepthbuf_fragment>
    float r = length(vPos) / uExtent;
    float radial = 1.0 - smoothstep(0.25, 1.0, r);
    float fine = gridLine(vPos, uSpacing) * (1.0 - uFade);
    float coarse = gridLine(vPos, uSpacing * 10.0);
    float a = max(fine * 0.5, coarse) * radial * 0.12;
    if (a < 0.003) discard;
    gl_FragColor = vec4(0.55, 0.68, 1.0, a);
  }
`

function BuildVisuals() {
  const camera = useThree((s) => s.camera)
  const tmp = useRef(new THREE.Vector3())
  const prediction = useRef<Prediction | null>(null)

  const objs = useMemo(() => {
    const grid = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: gridVertex,
        fragmentShader: gridFragment,
        uniforms: { uSpacing: { value: 1 }, uFade: { value: 0 }, uExtent: { value: 1 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    grid.frustumCulled = false

    const ghostMat = new THREE.MeshBasicMaterial({ color: '#a8c1ff', transparent: true, opacity: 0.55, depthWrite: false })
    const ghost = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), ghostMat)
    ghost.frustumCulled = false

    const lineMat = (color: string, opacity: number) =>
      new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    const ringGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(129 * 3), 3))
    const ring = new THREE.Line(ringGeo, lineMat('#7aa2ff', 0.6))
    ring.frustumCulled = false

    const parentGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(65 * 3), 3))
    const parentRing = new THREE.Line(parentGeo, lineMat('#ffd27a', 0.9))
    parentRing.frustumCulled = false

    const stemGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    const stem = new THREE.Line(stemGeo, lineMat('#a8c1ff', 0.5))
    stem.frustumCulled = false

    const arrowGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    const arrow = new THREE.Line(arrowGeo, lineMat('#ffffff', 0.9))
    arrow.frustumCulled = false

    const pathGeo = new THREE.BufferGeometry()
    pathGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2000 * 3), 3))
    pathGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(2000 * 3), 3))
    const path = new THREE.Line(
      pathGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    )
    path.frustumCulled = false
    return { grid, ghost, ghostMat, ring, parentRing, stem, arrow, path }
  }, [])

  useFrame(() => {
    const ui = useUI.getState()
    const camDist = camera.position.length()
    const now = performance.now()

    // Plane normal: the focused body's orbital plane, else the system's.
    if (now - build.lastNormalAt > 300 && !build.drag) {
      build.lastNormalAt = now
      const fi = ui.focusId !== null ? world.indexOf(ui.focusId) : -1
      const n = fi >= 0 ? orbitNormal(world, fi, engine.hierarchy) : systemNormal(world)
      build.normal.set(n[0], n[1], n[2]).normalize()
    }

    // Grid sized to the zoom level, with spacing snapping to powers of ten.
    const { grid } = objs
    grid.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), build.normal)
    const extent = camDist * 3
    grid.scale.setScalar(extent)
    const mat = grid.material as THREE.ShaderMaterial
    const raw = camDist / 8
    const exp = Math.floor(Math.log10(raw))
    mat.uniforms.uSpacing.value = 10 ** exp / extent
    mat.uniforms.uFade.value = Math.log10(raw) - exp
    mat.uniforms.uExtent.value = 1

    const p = hoverPoint(tmp.current)
    const d = defaultsFor(ui.placeKind)
    const drag = build.drag
    const showHover = !!p && (build.pointerInside || !!drag)

    // Ghost body under the cursor (or at the drag anchor).
    const anchor = drag ? hoverAnchorRender(drag) : p
    objs.ghost.visible = showHover && !!anchor
    if (anchor) {
      objs.ghost.position.copy(anchor)
      const minR = 3 * frameState.unitsPerPixel * camera.position.distanceTo(anchor)
      objs.ghost.scale.setScalar(Math.max(exaggerated(d.radius, ui.settings.sizeScale), minR))
      const c = ui.placeKind === Kind.BlackHole ? [0.2, 0.2, 0.2] : d.color
      objs.ghostMat.color.setRGB(c[0], c[1], c[2])
    }

    // Stem down to the plane when lifted off it.
    objs.stem.visible = showHover && !drag && build.height !== 0 && !!build.base
    if (objs.stem.visible && build.base && p) {
      const a = objs.stem.geometry.attributes.position as THREE.BufferAttribute
      a.setXYZ(0, build.base.x, build.base.y, build.base.z)
      a.setXYZ(1, p.x, p.y, p.z)
      a.needsUpdate = true
    }

    // Parent highlight + auto-orbit preview ring.
    let parent = -1
    if (anchor && showHover) {
      if (drag) parent = drag.parentId !== null ? world.indexOf(drag.parentId) : -1
      else parent = parentFor(toAbs(anchor), d.mass)
    }
    objs.parentRing.visible = parent >= 0
    objs.ring.visible = parent >= 0 && !drag && ui.autoOrbit && ui.tool === 'place'
    if (parent >= 0 && anchor) {
      const pc = new THREE.Vector3(frameState.renderPos[parent * 3], frameState.renderPos[parent * 3 + 1], frameState.renderPos[parent * 3 + 2])
      const pr = frameState.drawR[parent] * 1.5 + 6 * frameState.unitsPerPixel * camera.position.distanceTo(pc)
      writeCircle(objs.parentRing, pc, pr, camera.position.clone().sub(pc).normalize())
      if (objs.ring.visible) {
        const rel = anchor.clone().sub(pc)
        const dir = new THREE.Vector3().crossVectors(build.normal, rel)
        const orbitN = new THREE.Vector3().crossVectors(rel, dir).normalize()
        writeCircle(objs.ring, pc, rel.length(), orbitN, rel)
      }
    }

    // Drag: arrow + predicted path.
    objs.arrow.visible = !!drag
    objs.path.visible = !!drag
    launchHud.update(null)
    if (drag) {
      const start = hoverAnchorRender(drag)
      const a = objs.arrow.geometry.attributes.position as THREE.BufferAttribute
      a.setXYZ(0, start.x, start.y, start.z)
      a.setXYZ(1, drag.end.x, drag.end.y, drag.end.z)
      a.needsUpdate = true
      updatePrediction(drag, camDist, prediction, objs.path, camera)
    }
  })

  return (
    <>
      <primitive object={objs.grid} />
      <primitive object={objs.ghost} />
      <primitive object={objs.ring} />
      <primitive object={objs.parentRing} />
      <primitive object={objs.stem} />
      <primitive object={objs.arrow} />
      <primitive object={objs.path} />
    </>
  )
}

/** Fill a line with a circle of radius r around c, in the plane with normal n. */
function writeCircle(line: THREE.Line, c: THREE.Vector3, r: number, n: THREE.Vector3, start?: THREE.Vector3) {
  const attr = line.geometry.attributes.position as THREE.BufferAttribute
  const segs = attr.count - 1
  const u = (start ? start.clone() : new THREE.Vector3(1, 0, 0).cross(n).lengthSq() > 1e-6 ? new THREE.Vector3(1, 0, 0).cross(n) : new THREE.Vector3(0, 1, 0).cross(n))
    .projectOnPlane(n)
    .normalize()
  const w = new THREE.Vector3().crossVectors(n, u).normalize()
  for (let k = 0; k <= segs; k++) {
    const t = (k / segs) * Math.PI * 2
    attr.setXYZ(k, c.x + (u.x * Math.cos(t) + w.x * Math.sin(t)) * r, c.y + (u.y * Math.cos(t) + w.y * Math.sin(t)) * r, c.z + (u.z * Math.cos(t) + w.z * Math.sin(t)) * r)
  }
  attr.needsUpdate = true
}

function updatePrediction(
  drag: Drag,
  camDist: number,
  prediction: React.RefObject<Prediction | null>,
  path: THREE.Line,
  camera: THREE.Camera,
) {
  const launch = currentLaunch(drag, camDist)
  if (!launch) return
  const parent = launch.parent
  const r = Math.hypot(launch.rel[0], launch.rel[1], launch.rel[2])
  const mu = parent >= 0 ? G * world.mass[parent] : 0
  const tCirc = parent >= 0 ? 2 * Math.PI * Math.sqrt((r * r * r) / mu) : 365
  const horizon = Math.min(3e5, Math.max(0.5, 2 * tCirc))

  // (Re)build the ghost future when needed; extend it a slice per frame.
  const tNow = () => world.time - (drag.ghost?.t0 ?? 0)
  if (
    !drag.ghost ||
    drag.ghost.structure !== engine.structureVersion ||
    tNow() > (drag.ghost.maxSteps - 10) * drag.ghost.dt * 0.5
  ) {
    drag.ghost = new Ghost(world, horizon, GHOST_STEPS, engine.structureVersion)
  }
  const ghost = drag.ghost
  ghost.extend(GHOST_BUDGET_PER_FRAME)

  let maxTime = horizon
  if (parent >= 0) {
    const el = elementsFrom(launch.rel, launch.relVel, mu)
    if (el.bound) maxTime = Math.min(horizon, el.period * 1.02)
  }
  const pred = predictPath(ghost, launch.pos, launch.vel, tNow(), maxTime, prediction.current ?? undefined)
  prediction.current = pred

  // Draw relative to the focused body's predicted motion (same frame as trails).
  const ui = useUI.getState()
  const fGhost = ui.focusId !== null ? ghost.indexOfId(ui.focusId) : -1
  const fi = ui.focusId !== null ? world.indexOf(ui.focusId) : -1
  const P = path.geometry.attributes.position as THREE.BufferAttribute
  const C = path.geometry.attributes.color as THREE.BufferAttribute
  const fp: Vec3 = [0, 0, 0]
  let count = 0
  for (let k = 0; k < pred.count; k++) {
    let x = pred.points[k * 3] - engine.origin[0]
    let y = pred.points[k * 3 + 1] - engine.origin[1]
    let z = pred.points[k * 3 + 2] - engine.origin[2]
    if (fGhost >= 0 && fi >= 0 && ghost.positionAt(fGhost, pred.times[k], fp)) {
      x = pred.points[k * 3] - fp[0] + world.pos[fi * 3] - engine.origin[0]
      y = pred.points[k * 3 + 1] - fp[1] + world.pos[fi * 3 + 1] - engine.origin[1]
      z = pred.points[k * 3 + 2] - fp[2] + world.pos[fi * 3 + 2] - engine.origin[2]
    }
    P.setXYZ(count, x, y, z)
    const f = 1 - (k / Math.max(1, pred.count - 1)) * 0.85
    C.setXYZ(count, 0.65 * f, 0.8 * f, 1.0 * f)
    count++
  }
  path.geometry.setDrawRange(0, count)
  P.needsUpdate = true
  C.needsUpdate = true

  // HUD: speed readout at the cursor and an ✕ where it would hit something.
  const kms = fmtSpeedKms(Math.hypot(...launch.relVel), ui.settings.units)
  let note = ''
  if (parent >= 0) {
    const vc = circularSpeed(world.mass[parent], r)
    const ratio = Math.hypot(...launch.relVel) / vc
    note = ratio >= Math.SQRT2 ? 'escape' : `${ratio.toFixed(2)}× circular`
  }
  const endScreen = toScreen(drag.end, camera)
  let hit: { x: number; y: number; name: string } | null = null
  if (pred.hit >= 0 && count > 0) {
    const last = new THREE.Vector3(P.getX(count - 1), P.getY(count - 1), P.getZ(count - 1))
    const s = toScreen(last, camera)
    const hi = world.indexOf(ghost.ids[pred.hit])
    hit = { ...s, name: hi >= 0 ? world.names[hi] : '' }
  }
  launchHud.update({
    x: endScreen.x,
    y: endScreen.y,
    text: `${kms}${note ? ` · ${note}` : ''}${parent >= 0 ? ` around ${world.names[parent]}` : ''}`,
    hit,
  })
}

function toScreen(p: THREE.Vector3, camera: THREE.Camera) {
  const v = p.clone().project(camera)
  return { x: (v.x * 0.5 + 0.5) * frameState.viewportW, y: (-v.y * 0.5 + 0.5) * frameState.viewportH }
}
