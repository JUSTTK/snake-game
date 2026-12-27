import { memo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Point } from '../../types/game';

interface PulseRingProps {
  point: Point;
  cellSize: number;
  paused: boolean;
}

const mint = '#49ffd1';

export const PulseRing = memo(({ point, cellSize, paused }: PulseRingProps) => {
  const hoop = useRef<THREE.Group>(null);
  const arcs = useRef<THREE.Group>(null);
  const time = useRef(0);

  useFrame(({ camera }, delta) => {
    if (!hoop.current || !arcs.current) return;
    // The aperture stays legible even at low camera angles and during orbit.
    hoop.current.quaternion.copy(camera.quaternion);
    if (paused) return;
    time.current += Math.min(delta, 0.1);
    const wave = Math.sin(time.current * 4);
    hoop.current.position.y = 0.56 + 0.07 * wave;
    arcs.current.rotation.z = time.current * 1.9;
    arcs.current.scale.setScalar(1 + 0.05 * wave);
  });

  return (
    <group position={[(point.x + 0.5) * cellSize, 0, (point.y + 0.5) * cellSize]} scale={cellSize}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.29, 0.42, 32]} />
        <meshBasicMaterial color={mint} toneMapped={false} transparent opacity={0.32} depthWrite={false} />
      </mesh>
      <group ref={hoop} position={[0, 0.56, 0]}>
        <mesh>
          <torusGeometry args={[0.3, 0.06, 8, 36]} />
          <meshBasicMaterial color={mint} toneMapped={false} />
        </mesh>
        <group ref={arcs}>
          {[0, Math.PI].map((angle) => (
            <mesh key={angle} rotation={[0, 0, angle]}>
              <ringGeometry args={[0.408, 0.468, 12, 1, 0, Math.PI * 0.42]} />
              <meshBasicMaterial color="#dbfff6" toneMapped={false} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
});
