import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { engine, world } from '../engine'
import { Kind } from '../sim/bodies'
import { MAX_BODIES } from '../sim/constants'
import { frameState } from './frameState'

const vertexShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec3 aColor;
  attribute vec3 aLight;
  attribute float aEmissive;
  varying vec3 vColor;
  varying vec3 vNormalV;
  varying vec3 vLightDirV;
  varying vec3 vViewDir;
  varying float vEmissive;

  void main() {
    mat4 model = modelMatrix * instanceMatrix;
    vec4 mv = viewMatrix * model * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vec3 center = (model * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vNormalV = normalize(mat3(viewMatrix) * normalize(mat3(model) * normal));
    vLightDirV = normalize(mat3(viewMatrix) * (aLight - center));
    vViewDir = normalize(-mv.xyz);
    vColor = aColor;
    vEmissive = aEmissive;
    #include <logdepthbuf_vertex>
  }
`

const fragmentShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec3 vColor;
  varying vec3 vNormalV;
  varying vec3 vLightDirV;
  varying vec3 vViewDir;
  varying float vEmissive;

  void main() {
    #include <logdepthbuf_fragment>
    vec3 n = normalize(vNormalV);
    float facing = max(dot(n, normalize(vViewDir)), 0.0);
    vec3 base = pow(vColor, vec3(2.2));
    vec3 c;
    if (vEmissive > 0.5) {
      // Stars: bright with gentle limb darkening; values above 1 feed the bloom pass.
      c = base * (0.55 + 0.45 * facing) * 3.0;
    } else {
      float diff = max(dot(n, normalize(vLightDirV)), 0.0);
      float rim = pow(1.0 - facing, 3.0);
      c = base * (0.06 + 0.94 * diff) + base * rim * 0.18;
    }
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`

/** Every body drawn with one instanced sphere mesh. */
export function Bodies() {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const camera = useThree((s) => s.camera)

  const { geometry, material, color, light, emissive } = useMemo(() => {
    const geometry = new THREE.SphereGeometry(1, 48, 24)
    const color = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BODIES * 3), 3)
    const light = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BODIES * 3), 3)
    const emissive = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BODIES), 1)
    for (const a of [color, light, emissive]) a.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aColor', color)
    geometry.setAttribute('aLight', light)
    geometry.setAttribute('aEmissive', emissive)
    const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader })
    return { geometry, material, color, light, emissive }
  }, [])

  useFrame(() => {
    const m = mesh.current
    if (!m) return
    const n = world.count
    const mat = m.instanceMatrix.array as Float32Array
    const rp = frameState.renderPos
    const lightIdx = engine.light
    for (let i = 0; i < n; i++) {
      const s = frameState.drawR[i]
      const o = i * 16
      mat[o] = s
      mat[o + 1] = 0
      mat[o + 2] = 0
      mat[o + 3] = 0
      mat[o + 4] = 0
      mat[o + 5] = s
      mat[o + 6] = 0
      mat[o + 7] = 0
      mat[o + 8] = 0
      mat[o + 9] = 0
      mat[o + 10] = s
      mat[o + 11] = 0
      mat[o + 12] = rp[i * 3]
      mat[o + 13] = rp[i * 3 + 1]
      mat[o + 14] = rp[i * 3 + 2]
      mat[o + 15] = 1

      const k = world.kind[i]
      const isStar = k === Kind.Star
      emissive.array[i] = isStar ? 1 : 0
      if (k === Kind.BlackHole) {
        color.array[i * 3] = 0
        color.array[i * 3 + 1] = 0
        color.array[i * 3 + 2] = 0
      } else {
        color.array[i * 3] = world.color[i * 3]
        color.array[i * 3 + 1] = world.color[i * 3 + 1]
        color.array[i * 3 + 2] = world.color[i * 3 + 2]
      }
      const li = i < lightIdx.length ? lightIdx[i] : -1
      if (li >= 0 && li < n && li !== i) {
        light.array[i * 3] = rp[li * 3]
        light.array[i * 3 + 1] = rp[li * 3 + 1]
        light.array[i * 3 + 2] = rp[li * 3 + 2]
      } else {
        // No star to light it: use a headlight from the camera.
        light.array[i * 3] = camera.position.x
        light.array[i * 3 + 1] = camera.position.y
        light.array[i * 3 + 2] = camera.position.z
      }
    }
    m.count = n
    m.instanceMatrix.needsUpdate = true
    color.needsUpdate = true
    light.needsUpdate = true
    emissive.needsUpdate = true
  })

  return <instancedMesh ref={mesh} args={[geometry, material, MAX_BODIES]} frustumCulled={false} />
}
