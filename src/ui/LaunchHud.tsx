import { useEffect, useRef } from 'react'

interface HudState {
  x: number
  y: number
  text: string
  hit: { x: number; y: number; name: string } | null
}

let readout: HTMLDivElement | null = null
let marker: HTMLDivElement | null = null

/** Imperative handle so the render loop can update the HUD without React re-renders. */
export const launchHud = {
  update(s: HudState | null) {
    if (!readout || !marker) return
    if (!s) {
      readout.style.display = 'none'
      marker.style.display = 'none'
      return
    }
    readout.style.display = 'block'
    readout.style.transform = `translate(${s.x + 14}px, ${s.y + 10}px)`
    if (readout.textContent !== s.text) readout.textContent = s.text
    if (s.hit) {
      marker.style.display = 'block'
      marker.style.transform = `translate(${s.hit.x - 8}px, ${s.hit.y - 10}px)`
      marker.title = `Collides with ${s.hit.name}`
      marker.dataset.name = s.hit.name
    } else {
      marker.style.display = 'none'
    }
  },
}

/** Speed readout next to the cursor and a ✕ at the predicted impact point while launching. */
export function LaunchHud() {
  const r = useRef<HTMLDivElement>(null)
  const m = useRef<HTMLDivElement>(null)
  useEffect(() => {
    readout = r.current
    marker = m.current
    return () => {
      readout = null
      marker = null
    }
  }, [])
  return (
    <div className="launch-hud">
      <div ref={r} className="launch-readout" style={{ display: 'none' }} />
      <div ref={m} className="launch-hit" style={{ display: 'none' }}>
        ✕
      </div>
    </div>
  )
}
