import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface CyberArenaEnvironmentProps {
  width: number;
  height: number;
  cellSize: number;
}

/**
 * Surrounding Cyberpunk Megacity skyline, floating orbital megastructure rings,
 * anti-gravity under-deck reactor, holographic sky-banners, and rising neon data streams.
 * Uses InstancedMesh so 100+ architectural elements render in just a few draw calls (60 FPS).
 */
export const CyberArenaEnvironment: React.FC<CyberArenaEnvironmentProps> = ({
  width,
  height,
  cellSize,
}) => {
  const boardWidth = width * cellSize;
  const boardHeight = height * cellSize;
  const centerX = boardWidth / 2;
  const centerZ = boardHeight / 2;
  const halfSpan = Math.max(boardWidth, boardHeight) * 0.5;

  const orbitalRing1Ref = useRef<THREE.Mesh>(null);
  const orbitalRing2Ref = useRef<THREE.Mesh>(null);
  const reactorRingRef = useRef<THREE.Mesh>(null);
  const dataStreamsRef = useRef<THREE.InstancedMesh>(null);
  const buildingsRef = useRef<THREE.InstancedMesh>(null);
  const buildingStripsRef = useRef<THREE.InstancedMesh>(null);

  // Deterministic pseudo-random helper so skyline is stable across re-renders
  const skylineData = useMemo(() => {
    const count = 96;
    const items: {
      x: number;
      y: number;
      z: number;
      w: number;
      h: number;
      d: number;
      color: THREE.Color;
    }[] = [];

    const palette = [
      new THREE.Color('#00d9f5'),
      new THREE.Color('#00f5a0'),
      new THREE.Color('#a855f7'),
      new THREE.Color('#ff2a6d'),
      new THREE.Color('#38bdf8'),
    ];

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.14;
      const dist = halfSpan + cellSize * (5.5 + rand() * 19);
      const w = cellSize * (1.3 + rand() * 2.6);
      const d = cellSize * (1.3 + rand() * 2.6);
      const h = cellSize * (4 + rand() * 16);
      // Keep skyline base well below the arena deck so towers rise dramatically around it
      const topY = -cellSize * 2.2 + rand() * cellSize * 8.5;
      const y = topY - h / 2;

      items.push({
        x: centerX + Math.cos(angle) * dist,
        y,
        z: centerZ + Math.sin(angle) * dist,
        w,
        h,
        d,
        color: palette[Math.floor(rand() * palette.length)],
      });
    }
    return items;
  }, [centerX, centerZ, halfSpan, cellSize]);

  // Rising neon data light-streams around the arena perimeter
  const streamData = useMemo(() => {
    const count = 48;
    const list: { x: number; z: number; baseY: number; speed: number; height: number; phase: number }[] = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const dist = halfSpan + cellSize * (2.6 + (i % 5) * 1.8);
      list.push({
        x: centerX + Math.cos(angle) * dist,
        z: centerZ + Math.sin(angle) * dist,
        baseY: -cellSize * 12,
        speed: 3.5 + (i % 4) * 1.6,
        height: cellSize * (1.8 + (i % 3) * 1.1),
        phase: (i * 1.37) % 10,
      });
    }
    return list;
  }, [centerX, centerZ, halfSpan, cellSize]);

  // Populate static building InstancedMeshes once
  const initializedRef = useRef(false);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    if (!initializedRef.current && buildingsRef.current && buildingStripsRef.current) {
      skylineData.forEach((b, i) => {
        dummy.position.set(b.x, b.y, b.z);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        buildingsRef.current!.setMatrixAt(i, dummy.matrix);

        // Glowing neon crown/strip near top of each skyscraper
        dummy.position.set(b.x, b.y + b.h * 0.48, b.z);
        dummy.scale.set(b.w * 1.03, cellSize * 0.22, b.d * 1.03);
        dummy.updateMatrix();
        buildingStripsRef.current!.setMatrixAt(i, dummy.matrix);
        buildingStripsRef.current!.setColorAt(i, b.color);
      });
      buildingsRef.current.instanceMatrix.needsUpdate = true;
      buildingStripsRef.current.instanceMatrix.needsUpdate = true;
      if (buildingStripsRef.current.instanceColor) {
        buildingStripsRef.current.instanceColor.needsUpdate = true;
      }
      initializedRef.current = true;
    }

    // Rotate monumental orbital megastructure rings
    if (orbitalRing1Ref.current) {
      orbitalRing1Ref.current.rotation.z = t * 0.08;
    }
    if (orbitalRing2Ref.current) {
      orbitalRing2Ref.current.rotation.z = -t * 0.055;
    }
    if (reactorRingRef.current) {
      reactorRingRef.current.rotation.z = t * 0.45;
    }

    // Animate rising neon energy data-streams
    if (dataStreamsRef.current) {
      const spanY = cellSize * 26;
      for (let i = 0; i < streamData.length; i++) {
        const s = streamData[i];
        const y = s.baseY + ((t * s.speed + s.phase * 3) % spanY);
        dummy.position.set(s.x, y, s.z);
        dummy.scale.set(1, s.height, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        dataStreamsRef.current.setMatrixAt(i, dummy.matrix);
      }
      dataStreamsRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  // 4 floating cyber-bridges extending from the arena into the void
  const bridgeLength = cellSize * 9;
  const bridges: { pos: [number, number, number]; size: [number, number, number] }[] = [
    { pos: [centerX, -cellSize * 0.55, -bridgeLength / 2 - cellSize * 0.8], size: [cellSize * 2.4, cellSize * 0.16, bridgeLength] },
    { pos: [centerX, -cellSize * 0.55, boardHeight + bridgeLength / 2 + cellSize * 0.8], size: [cellSize * 2.4, cellSize * 0.16, bridgeLength] },
    { pos: [-bridgeLength / 2 - cellSize * 0.8, -cellSize * 0.55, centerZ], size: [bridgeLength, cellSize * 0.16, cellSize * 2.4] },
    { pos: [boardWidth + bridgeLength / 2 + cellSize * 0.8, -cellSize * 0.55, centerZ], size: [bridgeLength, cellSize * 0.16, cellSize * 2.4] },
  ];

  // 4 floating holographic sky-banners outside the arena
  const bannerOffset = halfSpan + cellSize * 4.2;
  const banners: { pos: [number, number, number]; rotY: number; color: string }[] = [
    { pos: [centerX, cellSize * 3.8, centerZ - bannerOffset], rotY: 0, color: '#00d9f5' },
    { pos: [centerX, cellSize * 3.8, centerZ + bannerOffset], rotY: Math.PI, color: '#00f5a0' },
    { pos: [centerX - bannerOffset, cellSize * 3.8, centerZ], rotY: Math.PI / 2, color: '#a855f7' },
    { pos: [centerX + bannerOffset, cellSize * 3.8, centerZ], rotY: -Math.PI / 2, color: '#ff2a6d' },
  ];

  return (
    <group>
      {/* Instanced Cyberpunk Megacity Skyscrapers (1 draw call) */}
      <instancedMesh ref={buildingsRef} args={[undefined, undefined, skylineData.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#060d1c" roughness={0.38} metalness={0.85} />
      </instancedMesh>

      {/* Instanced Glowing Neon Skyscraper Crown Strips (1 draw call) */}
      <instancedMesh ref={buildingStripsRef} args={[undefined, undefined, skylineData.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* Instanced Rising Neon Data Streams (1 draw call) */}
      <instancedMesh ref={dataStreamsRef} args={[undefined, undefined, streamData.length]}>
        <boxGeometry args={[0.07, 1, 0.07]} />
        <meshBasicMaterial
          color="#00d9f5"
          transparent
          opacity={0.42}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>

      {/* Monumental Floating Orbital Ring 1 */}
      <mesh
        ref={orbitalRing1Ref}
        position={[centerX, -cellSize * 1.4, centerZ]}
        rotation={[Math.PI / 2 + 0.14, 0.08, 0]}
      >
        <torusGeometry args={[halfSpan * 1.62, cellSize * 0.09, 10, 96]} />
        <meshBasicMaterial
          color="#00d9f5"
          transparent
          opacity={0.5}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Monumental Floating Orbital Ring 2 */}
      <mesh
        ref={orbitalRing2Ref}
        position={[centerX, -cellSize * 2.6, centerZ]}
        rotation={[Math.PI / 2 - 0.16, -0.1, 0]}
      >
        <torusGeometry args={[halfSpan * 1.95, cellSize * 0.065, 10, 96]} />
        <meshBasicMaterial
          color="#a855f7"
          transparent
          opacity={0.4}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Under-Deck Anti-Gravity Reactor Core */}
      <group position={[centerX, -cellSize * 1.5, centerZ]}>
        <mesh ref={reactorRingRef} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[halfSpan * 0.55, cellSize * 0.12, 10, 48]} />
          <meshBasicMaterial
            color="#00f5a0"
            transparent
            opacity={0.6}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -cellSize * 0.8, 0]}>
          <ringGeometry args={[halfSpan * 0.2, halfSpan * 0.45, 36]} />
          <meshBasicMaterial
            color="#00d9f5"
            transparent
            opacity={0.22}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* 4 Radiating Cyber-Energy Bridges */}
      {bridges.map((b, idx) => (
        <group key={`bridge-${idx}`}>
          <mesh position={b.pos}>
            <boxGeometry args={b.size} />
            <meshStandardMaterial color="#091428" roughness={0.35} metalness={0.85} />
          </mesh>
          <mesh position={[b.pos[0], b.pos[1] + cellSize * 0.09, b.pos[2]]}>
            <boxGeometry
              args={[
                idx < 2 ? cellSize * 0.16 : b.size[0],
                cellSize * 0.04,
                idx < 2 ? b.size[2] : cellSize * 0.16,
              ]}
            />
            <meshBasicMaterial color="#00d9f5" toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* 4 Floating Holographic Arena Sky-Banners */}
      {banners.map((banner, idx) => (
        <group key={`banner-${idx}`} position={banner.pos} rotation={[0, banner.rotY, 0]}>
          <mesh>
            <planeGeometry args={[boardWidth * 0.46, cellSize * 1.7]} />
            <meshBasicMaterial
              color={banner.color}
              transparent
              opacity={0.1}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* Top & Bottom glowing neon border bars */}
          <mesh position={[0, cellSize * 0.86, 0]}>
            <boxGeometry args={[boardWidth * 0.48, cellSize * 0.06, cellSize * 0.04]} />
            <meshBasicMaterial color={banner.color} toneMapped={false} />
          </mesh>
          <mesh position={[0, -cellSize * 0.86, 0]}>
            <boxGeometry args={[boardWidth * 0.48, cellSize * 0.06, cellSize * 0.04]} />
            <meshBasicMaterial color={banner.color} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
};
