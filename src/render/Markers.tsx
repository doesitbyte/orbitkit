import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { world } from '../engine'
import { Kind } from '../sim/bodies'
import { useUI } from '../store/ui'
import { frameState } from './frameState'

const billboardVertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
  }
`

const glowFragment = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uColor;
  uniform float uInner;
  varying vec2 vUv;
  void main() {
    #include <logdepthbuf_fragment>
    float d = length(vUv - 0.5) * 2.0;
    if (d > 1.0) discard;
    // Bright accretion ring just outside the horizon, fading outwards.
    float ring = exp(-pow((d - uInner * 1.25) / 0.08, 2.0)) * 2.5;
    float halo = smoothstep(1.0, uInner, d) * 0.5;
    float a = (ring + halo) * step(uInner, d);
    gl_FragColor = vec4(uColor * a, 1.0);
  }
`

const ringFragment = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uColor;
  uniform float uWidth;
  varying vec2 vUv;
  void main() {
    #include <logdepthbuf_fragment>
    float d = length(vUv - 0.5) * 2.0;
    float a = smoothstep(1.0 - uWidth * 2.0, 1.0 - uWidth, d) * (1.0 - smoothstep(1.0 - uWidth * 0.5, 1.0, d));
    if (a <= 0.001) discard;
    gl_FragColor = vec4(uColor, a * 0.9);
  }
`

const MAX_GLOWS = 16
const plane = new THREE.PlaneGeometry(2, 2)

function BlackHoleGlows() {
  const camera = useThree((s) => s.camera)
  const group = useRef<THREE.Group>(null)
  const meshes = useMemo(
    () =>
      Array.from({ length: MAX_GLOWS }, () => {
        const mat = new THREE.ShaderMaterial({
          vertexShader: billboardVertex,
          fragmentShader: glowFragment,
          uniforms: { uColor: { value: new THREE.Color(1.0, 0.55, 0.2) }, uInner: { value: 0.33 } },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
        const m = new THREE.Mesh(plane, mat)
        m.frustumCulled = false
        m.visible = false
        return m
      }),
    [],
  )

  useFrame(() => {
    let used = 0
    for (let i = 0; i < world.count && used < MAX_GLOWS; i++) {
      if (world.kind[i] !== Kind.BlackHole) continue
      const m = meshes[used++]
      m.visible = true
      m.position.set(frameState.renderPos[i * 3], frameState.renderPos[i * 3 + 1], frameState.renderPos[i * 3 + 2])
      m.scale.setScalar(frameState.drawR[i] * 3)
      m.quaternion.copy(camera.quaternion)
    }
    for (let k = used; k < MAX_GLOWS; k++) meshes[k].visible = false
  })

  return (
    <group ref={group}>
      {meshes.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </group>
  )
}

function SelectionRing() {
  const camera = useThree((s) => s.camera)
  const mesh = useMemo(() => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: billboardVertex,
      fragmentShader: ringFragment,
      uniforms: { uColor: { value: new THREE.Color('#a8c1ff') }, uWidth: { value: 0.08 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
    })
    const m = new THREE.Mesh(plane, mat)
    m.frustumCulled = false
    m.renderOrder = 10
    return m
  }, [])

  useFrame(() => {
    const id = useUI.getState().selectedId
    const i = id !== null ? world.indexOf(id) : -1
    mesh.visible = i >= 0
    if (i < 0) return
    const p = frameState.renderPos
    mesh.position.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
    const dist = camera.position.distanceTo(mesh.position)
    const px = frameState.unitsPerPixel * dist
    const r = frameState.drawR[i] * 1.35 + 7 * px
    mesh.scale.setScalar(r)
    ;(mesh.material as THREE.ShaderMaterial).uniforms.uWidth.value = Math.min(0.3, (2 * px) / r)
    mesh.quaternion.copy(camera.quaternion)
  })

  return <primitive object={mesh} />
}

export function Markers() {
  return (
    <>
      <BlackHoleGlows />
      <SelectionRing />
    </>
  )
}
