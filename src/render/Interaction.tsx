import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'
import { useUI } from '../store/ui'
import type { ControlsLike } from './controls'
import { pickBody } from './picking'

const CLICK_SLOP = 5

/** Pointer handling on the canvas for the Select tool: click to select, double-click to focus. */
export function Interaction() {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as ControlsLike | null
  const tool = useUI((s) => s.tool)

  // Left-drag orbits in Select mode; in building modes the left button belongs to the tool
  // and the camera moves with the right (rotate) and middle (pan) buttons instead.
  useEffect(() => {
    if (!controls) return
    controls.mouseButtons =
      tool === 'select'
        ? { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
        : { LEFT: -1, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }
  }, [controls, tool])

  useEffect(() => {
    const el = gl.domElement
    let downX = 0
    let downY = 0
    let downButton = -1

    const local = (e: MouseEvent) => {
      const r = el.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top] as const
    }

    const onDown = (e: PointerEvent) => {
      downX = e.clientX
      downY = e.clientY
      downButton = e.button
    }
    const onUp = (e: PointerEvent) => {
      if (downButton !== 0 || e.button !== 0) return
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > CLICK_SLOP) return
      const ui = useUI.getState()
      if (ui.tool !== 'select') return
      const [x, y] = local(e)
      ui.select(pickBody(x, y, camera))
    }
    const onDouble = (e: MouseEvent) => {
      const ui = useUI.getState()
      if (ui.tool !== 'select') return
      const [x, y] = local(e)
      const id = pickBody(x, y, camera)
      if (id !== null) ui.select(id)
      ui.focus(id)
    }
    const onContext = (e: MouseEvent) => e.preventDefault()

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('dblclick', onDouble)
    el.addEventListener('contextmenu', onContext)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('dblclick', onDouble)
      el.removeEventListener('contextmenu', onContext)
    }
  }, [gl, camera])

  return null
}
