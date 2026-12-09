import { OrbitControls, Stars } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import { useRef } from 'react'
import type * as THREE from 'three'
import { useUI } from '../store/ui'
import { Bodies } from './Bodies'
import { BuildTools } from './BuildTools'
import { Effects } from './Effects'
import { Interaction } from './Interaction'
import { LabelUpdater } from './Labels'
import { Markers } from './Markers'
import { SimLoop } from './SimLoop'
import { Trails } from './Trails'

/** Starfield that travels with the camera so it always reads as infinitely far away. */
function Starfield() {
  const group = useRef<THREE.Group>(null)
  const camera = useThree((s) => s.camera)
  useFrame(() => {
    group.current?.position.copy(camera.position)
  })
  return (
    <group ref={group}>
      <Stars radius={300} depth={200} count={7000} factor={6} saturation={0.15} fade speed={0.2} />
    </group>
  )
}

export function Scene() {
  const bloom = useUI((s) => s.settings.bloom)
  const starfield = useUI((s) => s.settings.starfield)
  return (
    <Canvas
      camera={{ position: [0, 25, 45], fov: 50, near: 0.001, far: 1e5 }}
      gl={{ antialias: true, logarithmicDepthBuffer: true }}
      dpr={[1, 2]}
      style={{ position: 'absolute', inset: 0 }}
    >
      <color attach="background" args={['#030409']} />
      <OrbitControls makeDefault enableDamping dampingFactor={0.12} zoomSpeed={1.2} />
      <SimLoop />
      {starfield && <Starfield />}
      <Trails />
      <Bodies />
      <Markers />
      <Effects />
      <LabelUpdater />
      <Interaction />
      <BuildTools />
      {bloom && (
        <EffectComposer>
          <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.2} intensity={1.1} radius={0.75} />
        </EffectComposer>
      )}
    </Canvas>
  )
}
