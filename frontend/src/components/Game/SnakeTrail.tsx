import React, { useEffect, useMemo, useRef } from 'react';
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

const trailVertex = `
  attribute float aOpacity;
  varying float vOpacity;
  varying vec2 vUv;
  void main() {
    vOpacity = aOpacity;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const trailFragment = `
  uniform vec3 tint;
  varying float vOpacity;
  varying vec2 vUv;
  void main() {
    if (vOpacity <= 0.001) discard;
    float glow = 1. - smoothstep(.02, .5, distance(vUv, vec2(.5)));
    gl_FragColor = vec4(tint, vOpacity * glow);
  }
`;

/**
 * Leak-free Tron-style neon floor afterimage trail batched into a single
 * InstancedMesh backed by a fixed ring buffer (1 draw call, zero per-tick GC).
 */
export const SnakeTrail: React.FC<SnakeTrailProps> = React.memo(({
  snake,
  cellSize,
  maxTrailLength = 8,
}) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const ringRef = useRef<TrailNode[]>([]);
  const cursorRef = useRef(0);
  const countRef = useRef(0);
  const lastHeadKeyRef = useRef<string>('');

  const trailColor = snake.shielded
    ? '#fbbf24'
    : snake.slowed
      ? '#38bdf8'
      : snake.color || '#00f5a0';

  const { geometry, opacityAttr, uniforms, dummy } = useMemo(() => {
    const geom = new THREE.PlaneGeometry(cellSize * 0.78, cellSize * 0.78);
    geom.rotateX(-Math.PI / 2);
    const opacities = new Float32Array(maxTrailLength);
    const attr = new THREE.InstancedBufferAttribute(opacities, 1);
    geom.setAttribute('aOpacity', attr);
    return {
      geometry: geom,
      opacityAttr: attr,
      uniforms: { tint: { value: new THREE.Color(trailColor) } },
      dummy: new THREE.Object3D(),
    };
  }, [cellSize, maxTrailLength]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    uniforms.tint.value.set(trailColor);
  }, [trailColor, uniforms]);

  const head: Point | undefined = snake.body?.[0];
  const headX = head?.x;
  const headY = head?.y;

  useEffect(() => {
    if (headX === undefined || headY === undefined) return;
    const key = `${headX},${headY}`;
    if (key === lastHeadKeyRef.current) return;
    lastHeadKeyRef.current = key;

    const ring = ringRef.current;
    const slot = cursorRef.current;
    const worldX = headX * cellSize + cellSize / 2;
    const worldZ = headY * cellSize + cellSize / 2;
    if (ring[slot]) {
      ring[slot].x = worldX;
      ring[slot].z = worldZ;
      ring[slot].createdAt = performance.now();
    } else {
      ring[slot] = { x: worldX, z: worldZ, createdAt: performance.now() };
    }
    cursorRef.current = (slot + 1) % maxTrailLength;
    if (countRef.current < maxTrailLength) {
      countRef.current++;
    }
  }, [headX, headY, cellSize, maxTrailLength]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const now = performance.now();
    const ring = ringRef.current;
    const activeCount = countRef.current;
    const opacityArray = opacityAttr.array as Float32Array;
    let visibleAny = false;

    for (let i = 0; i < maxTrailLength; i++) {
      const node = i < activeCount ? ring[i] : undefined;
      if (!node) {
        opacityArray[i] = 0;
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }

      const age = (now - node.createdAt) / 1000;
      const maxAge = 1.1;
      if (age >= maxAge) {
        opacityArray[i] = 0;
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }

      visibleAny = true;
      const life = 1 - age / maxAge;
      const scale = 0.45 + life * 0.45;
      dummy.position.set(node.x, 0.015, node.z);
      dummy.scale.set(scale, 1, scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      opacityArray[i] = life * 0.34;
    }

    mesh.visible = visibleAny;
    if (visibleAny) {
      mesh.instanceMatrix.needsUpdate = true;
      opacityAttr.needsUpdate = true;
    }
  });

  return (
    <instancedMesh ref={meshRef} args={[geometry, undefined, maxTrailLength]} frustumCulled={false}>
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={trailVertex}
        fragmentShader={trailFragment}
        transparent
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </instancedMesh>
  );
});
