import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { engine, world } from '../engine'
import { frameState } from './frameState'

const PER_BURST = 90
const MAX_PARTICLES = PER_BURST * 24
const LIFE_MS = 1600

const vertexShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uScale;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uScale / -mv.z, 1.0, 64.0);
    vColor = aColor;
    #include <logdepthbuf_vertex>
  }
`

const fragmentShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec3 vColor;
  void main() {
    #include <logdepthbuf_fragment>
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    gl_FragColor = vec4(vColor * (1.0 - d * d), 1.0);
  }
`

/** Cheap rand from a seed so each burst's particles are stable frame to frame. */
function hash(n: number) {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

/** Purely visual particle bursts at merge sites (they don't take part in the physics). */
export function Effects() {
  const { points, pos, size, color, material } = useMemo(() => {
    const geometry = new THREE.BufferGeometry()
    const pos = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3)
    const size = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES), 1)
    const color = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3)
    geometry.setAttribute('position', pos)
    geometry.setAttribute('aSize', size)
    geometry.setAttribute('aColor', color)
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uScale: { value: 1 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    return { points, pos, size, color, material }
  }, [])

  useFrame(() => {
    const now = performance.now()
    const bursts = engine.bursts
    for (let b = bursts.length - 1; b >= 0; b--) if (now - bursts[b].start > LIFE_MS) bursts.splice(b, 1)
    while (bursts.length * PER_BURST > MAX_PARTICLES) bursts.shift()

    material.uniforms.uScale.value = 1 / frameState.unitsPerPixel
    const P = pos.array as Float32Array
    const S = size.array as Float32Array
    const C = color.array as Float32Array
    let p = 0
    for (const burst of bursts) {
      const age = (now - burst.start) / LIFE_MS
      const si = world.indexOf(burst.survivorId)
      let cx: number
      let cy: number
      let cz: number
      let R: number
      if (si >= 0) {
        cx = frameState.renderPos[si * 3]
        cy = frameState.renderPos[si * 3 + 1]
        cz = frameState.renderPos[si * 3 + 2]
        R = frameState.drawR[si]
      } else {
        cx = burst.pos[0] - engine.origin[0]
        cy = burst.pos[1] - engine.origin[1]
        cz = burst.pos[2] - engine.origin[2]
        R = burst.radius
      }
      const spread = 1 - (1 - age) ** 3
      const fade = (1 - age) ** 2
      for (let k = 0; k < PER_BURST; k++) {
        const s = burst.seed * 1000 + k
        const u = hash(s) * 2 - 1
        const th = hash(s + 0.5) * Math.PI * 2
        const sp = 0.6 + hash(s + 0.25) * 2.4
        const r = Math.sqrt(1 - u * u)
        const d = R * (1 + sp * 3 * spread)
        P[p * 3] = cx + r * Math.cos(th) * d
        P[p * 3 + 1] = cy + u * d
        P[p * 3 + 2] = cz + r * Math.sin(th) * d
        S[p] = R * (0.25 + 0.3 * hash(s + 0.75))
        const hot = hash(s + 0.9)
        C[p * 3] = 2.2 * fade
        C[p * 3 + 1] = (0.9 + hot) * fade
        C[p * 3 + 2] = 0.4 * hot * fade
        p++
      }
    }
    points.geometry.setDrawRange(0, p)
    pos.needsUpdate = true
    size.needsUpdate = true
    color.needsUpdate = true
  })

  return <primitive object={points} />
}
