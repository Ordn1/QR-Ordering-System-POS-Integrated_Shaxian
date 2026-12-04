import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Suspense } from 'react';

import LivingDish from './LivingDish';

const SWING = 0.55;
const CAMERA = [0, 0, 2.6];
const FILL = { position: 'absolute', inset: 0 };

export default function DishStage({ image, depth, steam, onReady }) {
  return (
    <Canvas
      className="item-detail-stage"
      style={FILL}
      dpr={[1, 2]}
      gl={{ alpha: true }}
      camera={{ position: CAMERA, fov: 32 }}
    >
      <Suspense fallback={null}>
        <LivingDish image={image} depth={depth} steam={steam} fit={0.86} onReady={onReady} />
      </Suspense>
      <OrbitControls
        enableZoom={false}
        enablePan={false}
        minPolarAngle={Math.PI / 2 - SWING}
        maxPolarAngle={Math.PI / 2 + SWING}
        minAzimuthAngle={-SWING}
        maxAzimuthAngle={SWING}
      />
    </Canvas>
  );
}
