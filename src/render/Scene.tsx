import { OrbitControls, Stars } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'

export function Scene() {
  return (
    <Canvas
      camera={{ position: [0, 30, 60], fov: 50, near: 0.01, far: 1e6 }}
      gl={{ antialias: true, logarithmicDepthBuffer: true }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <color attach="background" args={['#04050a']} />
      <Stars radius={5000} depth={2000} count={6000} factor={60} saturation={0} fade speed={0.3} />
      <OrbitControls makeDefault enableDamping />
    </Canvas>
  )
}
