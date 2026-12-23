import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Food as FoodType } from '../../types/game';

interface ThreeJSFoodProps {
  food: FoodType;
  cellSize: number;
  showLight?: boolean;
}

const FOOD_COLORS: Record<FoodType['type'], string> = {
  NORMAL: '#ff3b6b',
  SPECIAL: '#fbbf24',
  SLOW: '#38bdf8',
  SHIELD: '#f59e0b',
  SHRINK: '#c084fc',
};

const glowVertex = `varying vec2 v;
  void main(){ v=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const glowFragment = `varying vec2 v; uniform vec3 tint;
  void main(){gl_FragColor=vec4(tint,.52*exp(-21.*dot(v,v)));}`;

// Share unit-scale geometries across all food instances so respawns never
// reallocate GPU vertex buffers.
const sharedGeometries = {
  glowPlane: new THREE.PlaneGeometry(2.35, 2.35),
  groundRing: new THREE.RingGeometry(0.34, 0.44, 32),
  beacon: new THREE.CylinderGeometry(0.03, 0.18, 1.65, 16, 1, true),
  normalCore: new THREE.OctahedronGeometry(0.28, 2),
  normalRing: new THREE.TorusGeometry(0.4, 0.032, 10, 32),
  specialCore: new THREE.OctahedronGeometry(0.34, 0),
  specialRingOuter: new THREE.TorusGeometry(0.48, 0.036, 12, 36),
  specialRingInner: new THREE.TorusGeometry(0.42, 0.024, 10, 32),
  slowCore: new THREE.IcosahedronGeometry(0.32, 0),
  slowRing: new THREE.TorusGeometry(0.46, 0.03, 8, 32),
  shieldCore: new THREE.DodecahedronGeometry(0.3, 0),
  shieldCage: new THREE.IcosahedronGeometry(0.48, 1),
  shrinkCore: new THREE.TetrahedronGeometry(0.34, 0),
  shrinkRing: new THREE.TorusGeometry(0.45, 0.03, 8, 28),
};

export const ThreeJSFood: React.FC<ThreeJSFoodProps> = ({
  food,
  cellSize,
  showLight = true,
}) => {
  const coreGroupRef = useRef<THREE.Group>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const groundRingRef = useRef<THREE.Mesh>(null);

  const accentColor = FOOD_COLORS[food.type] ?? '#ff3b6b';
  const glowUniforms = useMemo(() => ({ tint: { value: new THREE.Color(accentColor) } }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    glowUniforms.tint.value.set(accentColor);
  }, [accentColor, glowUniforms]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    if (coreGroupRef.current) {
      const floatY = Math.sin(t * 3.2) * 0.14;
      coreGroupRef.current.position.y = 0.56 + floatY;
      coreGroupRef.current.rotation.y = t * (food.type === 'NORMAL' ? 1.4 : 2.2);

      if (food.type !== 'NORMAL') {
        const pulse = 1 + Math.sin(t * 4.5) * 0.1;
        coreGroupRef.current.scale.setScalar(pulse);
      } else {
        coreGroupRef.current.scale.setScalar(1);
      }
    }

    if (outerRingRef.current) {
      outerRingRef.current.rotation.x = t * 1.8;
      outerRingRef.current.rotation.z = -t * 1.4;
    }

    if (groundRingRef.current) {
      const ringScale = 0.88 + Math.sin(t * 3.5) * 0.16;
      groundRingRef.current.scale.set(ringScale, ringScale, 1);
    }
  });

  const x = food.pos.x * cellSize + cellSize / 2;
  const z = food.pos.y * cellSize + cellSize / 2;

  return (
    <group position={[x, 0, z]} scale={cellSize}>
      <mesh geometry={sharedGeometries.glowPlane} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.009 / cellSize, 0]}>
        <shaderMaterial
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          uniforms={glowUniforms}
          vertexShader={glowVertex}
          fragmentShader={glowFragment}
        />
      </mesh>
      {/* Holographic ground projection target ring */}
      <mesh
        ref={groundRingRef}
        geometry={sharedGeometries.groundRing}
        position={[0, 0.02 / cellSize, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <meshBasicMaterial
          color={accentColor}
          transparent
          opacity={0.65}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Subtle holographic vertical energy beacon for special items */}
      {food.type !== 'NORMAL' && (
        <mesh geometry={sharedGeometries.beacon} position={[0, 0.85, 0]}>
          <meshBasicMaterial
            color={accentColor}
            transparent
            opacity={0.14}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      <group ref={coreGroupRef} position={[0, 0.56, 0]}>
        {food.type === 'NORMAL' && <NormalPlasmaCore outerRingRef={outerRingRef} />}
        {food.type === 'SPECIAL' && <SpecialQuantumCore outerRingRef={outerRingRef} />}
        {food.type === 'SLOW' && <SlowCryoCore outerRingRef={outerRingRef} />}
        {food.type === 'SHIELD' && <ShieldAegisCore outerRingRef={outerRingRef} />}
        {food.type === 'SHRINK' && <ShrinkSingularityCore outerRingRef={outerRingRef} />}
      </group>

      {showLight && (
        <pointLight
          position={[0, 0.65, 0]}
          color={accentColor}
          intensity={food.type === 'NORMAL' ? 1.4 : 2.1}
          distance={cellSize * 4.2}
          decay={2}
        />
      )}
    </group>
  );
};

interface CoreProps {
  outerRingRef: React.RefObject<THREE.Mesh>;
}

const NormalPlasmaCore: React.FC<CoreProps> = ({ outerRingRef }) => (
  <group>
    <mesh castShadow geometry={sharedGeometries.normalCore}>
      <meshStandardMaterial
        color="#ff3b6b"
        emissive="#ff1e56"
        emissiveIntensity={1.6}
        roughness={0.18}
        metalness={0.3}
        toneMapped={false}
      />
    </mesh>
    <mesh ref={outerRingRef} geometry={sharedGeometries.normalRing}>
      <meshStandardMaterial
        color="#fda4af"
        emissive="#ff3b6b"
        emissiveIntensity={1.3}
        metalness={0.8}
        roughness={0.2}
        toneMapped={false}
      />
    </mesh>
  </group>
);

const SpecialQuantumCore: React.FC<CoreProps> = ({ outerRingRef }) => (
  <group>
    <mesh castShadow geometry={sharedGeometries.specialCore}>
      <meshStandardMaterial
        color="#fde047"
        emissive="#f59e0b"
        emissiveIntensity={1.8}
        metalness={0.5}
        roughness={0.15}
        toneMapped={false}
      />
    </mesh>
    <mesh ref={outerRingRef} geometry={sharedGeometries.specialRingOuter}>
      <meshStandardMaterial
        color="#fef08a"
        emissive="#fbbf24"
        emissiveIntensity={1.5}
        toneMapped={false}
      />
    </mesh>
    <mesh rotation={[Math.PI / 2, Math.PI / 4, 0]} geometry={sharedGeometries.specialRingInner}>
      <meshStandardMaterial
        color="#ffffff"
        emissive="#f59e0b"
        emissiveIntensity={1.2}
        toneMapped={false}
      />
    </mesh>
  </group>
);

const SlowCryoCore: React.FC<CoreProps> = ({ outerRingRef }) => (
  <group>
    <mesh castShadow geometry={sharedGeometries.slowCore}>
      <meshStandardMaterial
        color="#7dd3fc"
        emissive="#0284c7"
        emissiveIntensity={1.7}
        metalness={0.4}
        roughness={0.12}
        transparent
        opacity={0.9}
        toneMapped={false}
      />
    </mesh>
    <mesh ref={outerRingRef} geometry={sharedGeometries.slowRing}>
      <meshStandardMaterial
        color="#bae6fd"
        emissive="#38bdf8"
        emissiveIntensity={1.5}
        toneMapped={false}
      />
    </mesh>
  </group>
);

const ShieldAegisCore: React.FC<CoreProps> = ({ outerRingRef }) => (
  <group>
    <mesh castShadow geometry={sharedGeometries.shieldCore}>
      <meshStandardMaterial
        color="#fbbf24"
        emissive="#d97706"
        emissiveIntensity={1.6}
        metalness={0.75}
        roughness={0.2}
        toneMapped={false}
      />
    </mesh>
    <mesh ref={outerRingRef} geometry={sharedGeometries.shieldCage}>
      <meshStandardMaterial
        color="#fde68a"
        emissive="#fbbf24"
        emissiveIntensity={1.2}
        wireframe
        transparent
        opacity={0.65}
        toneMapped={false}
      />
    </mesh>
  </group>
);

const ShrinkSingularityCore: React.FC<CoreProps> = ({ outerRingRef }) => (
  <group>
    <mesh castShadow geometry={sharedGeometries.shrinkCore}>
      <meshStandardMaterial
        color="#d8b4fe"
        emissive="#a855f7"
        emissiveIntensity={1.7}
        metalness={0.45}
        roughness={0.18}
        toneMapped={false}
      />
    </mesh>
    <mesh ref={outerRingRef} geometry={sharedGeometries.shrinkRing}>
      <meshStandardMaterial
        color="#f0abfc"
        emissive="#c084fc"
        emissiveIntensity={1.4}
        toneMapped={false}
      />
    </mesh>
  </group>
);
