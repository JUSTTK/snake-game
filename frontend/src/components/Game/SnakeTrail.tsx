import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Point, Snake } from '../../types/game';

interface SnakeTrailProps {
  snake: Snake;
  cellSize: number;
  maxTrailLength?: number;
}

interface TrailNode {
  x: number;
  z: number;
  createdAt: number;
}

/**
 * Leak-free Tron-style neon floor afterimage trail using a fixed pool of meshes.
 */
export const SnakeTrail: React.FC<SnakeTrailProps> = ({
  snake,
  cellSize,
  maxTrailLength = 8,
}) => {
  const nodesRef = useRef<TrailNode[]>([]);
  const lastHeadKeyRef = useRef<string>('');
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const matRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const head: Point | undefined = snake.body?.[0];
  const headX = head?.x;
  const headY = head?.y;

  useEffect(() => {
    if (headX === undefined || headY === undefined) return;
    const key = `${headX},${headY}`;
    if (key === lastHeadKeyRef.current) return;
    lastHeadKeyRef.current = key;

    const worldX = headX * cellSize + cellSize / 2;
    const worldZ = headY * cellSize + cellSize / 2;
    nodesRef.current = [
      { x: worldX, z: worldZ, createdAt: performance.now() },
      ...nodesRef.current,
    ].slice(0, maxTrailLength);
  }, [headX, headY, cellSize, maxTrailLength]);

  const trailColor = snake.shielded
    ? '#fbbf24'
    : snake.slowed
      ? '#38bdf8'
      : snake.color || '#00f5a0';

  useFrame(() => {
    const now = performance.now();
    const nodes = nodesRef.current;

    for (let i = 0; i < maxTrailLength; i++) {
      const mesh = meshRefs.current[i];
      const mat = matRefs.current[i];
      if (!mesh || !mat) continue;

      const node = nodes[i];
      if (!node) {
        mesh.visible = false;
        continue;
      }

      const age = (now - node.createdAt) / 1000;
      const maxAge = 1.1;
      if (age >= maxAge) {
        mesh.visible = false;
        continue;
      }

      const life = 1 - age / maxAge;
      mesh.visible = true;
      mesh.position.set(node.x, 0.015, node.z);
      const scale = 0.45 + life * 0.45;
      mesh.scale.set(scale, 1, scale);
      mat.opacity = life * 0.34;
    }
  });

  return (
    <group>
      {Array.from({ length: maxTrailLength }, (_, i) => (
        <mesh
          key={`trail-${i}`}
          ref={(el) => {
            meshRefs.current[i] = el;
          }}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        >
          <planeGeometry args={[cellSize * 0.78, cellSize * 0.78]} />
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[i] = el;
            }}
            color={trailColor}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
};

interface SnakeGlowTrailProps {
  snake: Snake;
  cellSize: number;
  intensity?: number;
}

/**
 * Subtle under-body cybernetic neon ground reflection aura following the snake segments.
 */
export const SnakeGlowTrail: React.FC<SnakeGlowTrailProps> = ({
  snake,
  cellSize,
  intensity = 0.22,
}) => {
  const glowColor = snake.shielded
    ? '#fbbf24'
    : snake.slowed
      ? '#38bdf8'
      : snake.color || '#00f5a0';

  if (!snake.body || snake.body.length === 0) return null;

  return (
    <group>
      {snake.body.slice(0, 12).map((segment, index) => {
        const x = segment.x * cellSize + cellSize / 2;
        const z = segment.y * cellSize + cellSize / 2;
        const fade = Math.max(0.15, 1 - index * 0.08);
        return (
          <mesh
            key={`glow-${snake.id}-${index}`}
            position={[x, 0.012, z]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <circleGeometry args={[cellSize * (index === 0 ? 0.65 : 0.48), 20]} />
            <meshBasicMaterial
              color={glowColor}
              transparent
              opacity={intensity * fade}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
};
