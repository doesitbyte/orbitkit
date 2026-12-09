import type * as THREE from 'three'

/** The subset of OrbitControls we touch (avoids depending on three-stdlib directly). */
export interface ControlsLike {
  enabled: boolean
  minDistance: number
  maxDistance: number
  target: THREE.Vector3
  mouseButtons: { LEFT?: number | null; MIDDLE?: number | null; RIGHT?: number | null }
  update: () => void
}
