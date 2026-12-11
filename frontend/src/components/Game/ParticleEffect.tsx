import React, { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export interface ParticleEffectProps {
  position: [number, number, number];
  type: 'food' | 'special' | 'turn' | 'death';
  isActive: boolean;
  onComplete?: () => void;
}

interface ParticleState {
  vx: number;
  vy: number;
  vz: number;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
}

const BURST_COLORS: Record<ParticleEffectProps['type'], string> = {
  food: '#ff3b6b',
  special: '#fbbf24',
  turn: '#00d9f5',
  death: '#ff2a6d',
};

export const ParticleEffect: React.FC<ParticleEffectProps> = ({
  position,
  type,
  isActive,
  onComplete,
}) => {
  const pointsRef = useRef<THREE.Points>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const [completed, setCompleted] = useState(false);
  const completedRef = useRef(false);
  const ringProgressRef = useRef(0);

  const colorHex = BURST_COLORS[type] ?? '#00f5a0';

  const { particles, positions, colors } = useMemo(() => {
    const count = type === 'death' ? 56 : type === 'special' ? 42 : 28;
    const baseColor = new THREE.Color(colorHex);
    const list: ParticleState[] = [];
    const posArr = new Float32Array(count * 3);
    const colArr = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const speed = (Math.random() * 0.08 + 0.03) * (type === 'death' ? 1.4 : 1);
      list.push({
        x: position[0],
        y: position[1],
        z: position[2],
        vx: Math.cos(angle) * speed,
        vy: Math.random() * 0.08 + 0.03,
        vz: Math.sin(angle) * speed,
        life: 0,
        maxLife: type === 'death' ? 55 : 36,
      });

      posArr[i * 3] = position[0];
      posArr[i * 3 + 1] = position[1];
      posArr[i * 3 + 2] = position[2];

      colArr[i * 3] = baseColor.r;
      colArr[i * 3 + 1] = baseColor.g;
      colArr[i * 3 + 2] = baseColor.b;
    }

    return { particles: list, positions: posArr, colors: colArr };
  }, [position, type, colorHex]);

  const baseColor = useMemo(() => new THREE.Color(colorHex), [colorHex]);

  useFrame((_, delta) => {
    if (!isActive || completedRef.current) return;

    const dt = Math.min(delta * 60, 2);

    // Animate floor shockwave ring
    ringProgressRef.current += 0.045 * dt;
    if (ringRef.current && ringMatRef.current) {
      const p = Math.min(ringProgressRef.current, 1);
      const scale = 0.5 + p * (type === 'death' ? 3.4 : 2.2);
      ringRef.current.scale.set(scale, scale, 1);
      ringMatRef.current.opacity = (1 - p) * 0.75;
    }

    if (!pointsRef.current) return;
    const posAttr = pointsRef.current.geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = pointsRef.current.geometry.attributes.color as THREE.BufferAttribute;
    const posArray = posAttr.array as Float32Array;
    const colArray = colAttr.array as Float32Array;

    let aliveCount = 0;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.life < p.maxLife) {
        aliveCount++;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= 0.0024 * dt;
        p.vx *= 0.96;
        p.vz *= 0.96;
        p.life += dt;

        const fade = Math.max(0, 1 - p.life / p.maxLife);
        posArray[i * 3] = p.x;
        posArray[i * 3 + 1] = Math.max(0.05, p.y);
        posArray[i * 3 + 2] = p.z;

        colArray[i * 3] = baseColor.r * fade;
        colArray[i * 3 + 1] = baseColor.g * fade;
        colArray[i * 3 + 2] = baseColor.b * fade;
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;

    if (aliveCount === 0 && !completedRef.current) {
      completedRef.current = true;
      setCompleted(true);
      onComplete?.();
    }
  });

  if (!isActive || completed) return null;

  return (
    <group>
      {/* Expanding holographic shockwave ring */}
      <mesh
        ref={ringRef}
        position={[position[0], 0.04, position[2]]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[0.35, 0.5, 32]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color={colorHex}
          transparent
          opacity={0.75}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Additive glowing spark burst */}
      <points ref={pointsRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            array={positions}
            count={particles.length}
            itemSize={3}
          />
          <bufferAttribute
            attach="attributes-color"
            array={colors}
            count={particles.length}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial
          size={type === 'death' ? 0.22 : 0.14}
          vertexColors
          transparent
          opacity={0.95}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
};
