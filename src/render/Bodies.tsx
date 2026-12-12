import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { engine, world } from '../engine'
import { Kind } from '../sim/bodies'
import { MAX_BODIES } from '../sim/constants'
import { frameState } from './frameState'
import { MAX_CASTERS, pickCasters } from './shadows'
import { useUI } from '../store/ui'

const vertexShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec3 aColor;
  attribute vec3 aLight;
  attribute float aLightR;
  attribute float aEmissive;
  varying vec3 vColor;
  varying vec3 vNormalV;
  varying vec3 vLightDirV;
  varying vec3 vViewDir;
  varying float vEmissive;
  varying vec3 vPos;
  varying vec3 vCenter;
  varying vec3 vLight;
  varying float vLightR;

  void main() {
    mat4 model = modelMatrix * instanceMatrix;
    vec4 world = model * vec4(position, 1.0);
    vec4 mv = viewMatrix * world;
    gl_Position = projectionMatrix * mv;
    vec3 center = (model * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vNormalV = normalize(mat3(viewMatrix) * normalize(mat3(model) * normal));
    vLightDirV = normalize(mat3(viewMatrix) * (aLight - center));
    vViewDir = normalize(-mv.xyz);
    vColor = aColor;
    vEmissive = aEmissive;
    vPos = world.xyz;
    vCenter = center;
    vLight = aLight;
    vLightR = aLightR;
    #include <logdepthbuf_vertex>
  }
`

const fragmentShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  #define MAX_CASTERS ${MAX_CASTERS}
  uniform vec4 uCasters[MAX_CASTERS];
  uniform int uCasterCount;
  varying vec3 vColor;
  varying vec3 vNormalV;
  varying vec3 vLightDirV;
  varying vec3 vViewDir;
  varying float vEmissive;
  varying vec3 vPos;
  varying vec3 vCenter;
  varying vec3 vLight;
  varying float vLightR;

  // Fraction of the star's disc still visible from this point, given every caster sphere.
  // Treats the star and each caster as discs on the sky: fully inside gives the umbra
  // (or an annular eclipse if the caster looks smaller than the star), partial overlap
  // fades smoothly through the penumbra.
  float sunlight(vec3 p) {
    vec3 toL = vLight - p;
    float dL = length(toL);
    if (vLightR <= 0.0 || dL <= 0.0) return 1.0;
    vec3 dirL = toL / dL;
    float aL = atan(vLightR, dL);
    float vis = 1.0;
    for (int k = 0; k < MAX_CASTERS; k++) {
      if (k >= uCasterCount) break;
      vec3 c = uCasters[k].xyz;
      float r = uCasters[k].w;
      if (length(c - vCenter) < r * 0.01) continue; // that's this body itself
      vec3 toC = c - p;
      float dC = length(toC);
      if (dC >= dL || dot(toC, dirL) <= 0.0) continue; // not between us and the star
      vec3 dirC = toC / dC;
      float aC = atan(r, max(dC - r, 1e-12));
      float sep = atan(length(cross(dirC, dirL)), dot(dirC, dirL));
      float inner = abs(aL - aC);
      float outer = aL + aC;
      if (sep >= outer) continue;
      float maxCover = min(1.0, (aC * aC) / (aL * aL));
      float cover = maxCover * (1.0 - smoothstep(inner, outer, sep));
      vis *= 1.0 - cover;
    }
    return vis;
  }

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
      if (diff > 0.0) diff *= sunlight(vPos);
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

  const { geometry, material, color, light, lightR, emissive } = useMemo(() => {
    const geometry = new THREE.SphereGeometry(1, 48, 24)
    const color = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BODIES * 3), 3)
    const light = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BODIES * 3), 3)
    const lightR = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BODIES), 1)
    const emissive = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BODIES), 1)
    for (const a of [color, light, lightR, emissive]) a.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aColor', color)
    geometry.setAttribute('aLight', light)
    geometry.setAttribute('aLightR', lightR)
    geometry.setAttribute('aEmissive', emissive)
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uCasters: { value: Array.from({ length: MAX_CASTERS }, () => new THREE.Vector4()) },
        uCasterCount: { value: 0 },
      },
    })
    return { geometry, material, color, light, lightR, emissive }
  }, [])
  const casters = useMemo(() => new Int32Array(MAX_CASTERS), [])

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
        lightR.array[i] = frameState.drawR[li]
      } else {
        lightR.array[i] = 0 // no shadows from a camera headlight
        // No star to light it: use a headlight from the camera.
        light.array[i * 3] = camera.position.x
        light.array[i * 3 + 1] = camera.position.y
        light.array[i * 3 + 2] = camera.position.z
      }
    }
    // Shadow casters, in drawn sizes so shadows match what's on screen.
    const uniforms = material.uniforms
    let castCount = 0
    if (useUI.getState().settings.shadows) {
      castCount = pickCasters(n, world.kind, rp, frameState.drawR, camera.position, casters)
      const slots = uniforms.uCasters.value as THREE.Vector4[]
      for (let k = 0; k < castCount; k++) {
        const ci = casters[k]
        slots[k].set(rp[ci * 3], rp[ci * 3 + 1], rp[ci * 3 + 2], frameState.drawR[ci])
      }
    }
    uniforms.uCasterCount.value = castCount

    m.count = n
    m.instanceMatrix.needsUpdate = true
    lightR.needsUpdate = true
    color.needsUpdate = true
    light.needsUpdate = true
    emissive.needsUpdate = true
  })

  return <instancedMesh ref={mesh} args={[geometry, material, MAX_BODIES]} frustumCulled={false} />
}
