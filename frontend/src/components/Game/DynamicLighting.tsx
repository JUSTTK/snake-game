import React, { useMemo, useRef } from 'react';
import { Environment, Lightformer } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Room } from '../../types/game';

interface DynamicLightingProps {
  room: Room;
  cellSize: number;
  focusSnakeId?: string;
  isPreview?: boolean;
}

const getDirectionVector = (direction: string): { x: number; z: number } => {
  switch (direction) {
    case 'UP':
      return { x: 0, z: -1 };
    case 'DOWN':
      return { x: 0, z: 1 };
    case 'LEFT':
      return { x: -1, z: 0 };
    case 'RIGHT':
      return { x: 1, z: 0 };
    default:
      return { x: 1, z: 0 };
  }
};

export const DynamicLighting: React.FC<DynamicLightingProps> = ({
  room,
  cellSize,
  focusSnakeId,
  isPreview = false,
}) => {
  const ambientLightRef = useRef<THREE.AmbientLight>(null);
  const directionalLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.DirectionalLight>(null);
  const targetVecRef = useRef(new THREE.Vector3(10, 18, -15));

  const boardCenter = useMemo(() => {
    const boardWidth = room.map_size.x * cellSize;
    const boardHeight = room.map_size.y * cellSize;
    return { x: boardWidth / 2, z: boardHeight / 2 };
  }, [room.map_size.x, room.map_size.y, cellSize]);

  const lightingParams = useMemo(() => {
    const activeSnakes = room.players?.filter((snake) => snake.alive !== false) || [];
    const totalSnakeLength = activeSnakes.reduce((sum, snake) => sum + snake.body.length, 0);
    const boost = Math.min(1 + totalSnakeLength * 0.012, 1.35);

    return {
      ambientIntensity: 0.45 * boost,
      mainLightIntensity: 1.55 * boost,
      rimLightIntensity: 0.85 * boost,
    };
  }, [room.players]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    if (ambientLightRef.current) {
      ambientLightRef.current.intensity =
        lightingParams.ambientIntensity * (1 + Math.sin(t * 0.6) * 0.05);
    }

    if (directionalLightRef.current) {
      const focusSnake =
        room.players?.find((s) => s.id === focusSnakeId) ??
        room.players?.find((s) => s.alive !== false);

      if (focusSnake && focusSnake.alive !== false && focusSnake.body.length > 0) {
        const head = focusSnake.body[0];
        const headX = head.x * cellSize + cellSize / 2;
        const headZ = head.y * cellSize + cellSize / 2;
        const dir = getDirectionVector(focusSnake.direction);
        const lead = cellSize * 2.2;
        targetVecRef.current.set(headX + dir.x * lead, 20, headZ + dir.z * lead - 8);
      } else {
        targetVecRef.current.set(boardCenter.x, 20, boardCenter.z - 10);
      }

      directionalLightRef.current.position.lerp(targetVecRef.current, 0.05);
    }

    if (rimLightRef.current) {
      const radius = cellSize * 9;
      const angle = t * 0.25;
      rimLightRef.current.position.set(
        boardCenter.x + Math.cos(angle) * radius,
        11,
        boardCenter.z + Math.sin(angle) * radius
      );
    }
  });

  return (
    <group>
      {/* Procedural studio neon environment for crisp metallic armor speculars */}
      {!isPreview && (
        <Environment resolution={128} frames={1}>
          <Lightformer
            form="rect"
            intensity={2.4}
            color="#00d9f5"
            position={[0, 12, -10]}
            rotation={[Math.PI / 3, 0, 0]}
            scale={[24, 4, 1]}
          />
          <Lightformer
            form="rect"
            intensity={1.8}
            color="#00f5a0"
            position={[12, 8, 12]}
            rotation={[Math.PI / 4, -Math.PI / 4, 0]}
            scale={[18, 3, 1]}
          />
          <Lightformer
            form="ring"
            intensity={1.4}
            color="#e0f2fe"
            position={[0, 16, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={14}
          />
        </Environment>
      )}

      <ambientLight ref={ambientLightRef} intensity={lightingParams.ambientIntensity} color="#a5c8ff" />

      {/* Main shadow-casting key light */}
      <directionalLight
        ref={directionalLightRef}
        position={[boardCenter.x, 20, boardCenter.z - 10]}
        intensity={lightingParams.mainLightIntensity}
        color="#e0f2fe"
        castShadow={!isPreview}
        shadow-mapSize-width={isPreview ? 512 : 1024}
        shadow-mapSize-height={isPreview ? 512 : 1024}
        shadow-camera-far={55}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-bias={-0.0005}
      />

      {/* Orbiting cyan cyber rim light */}
      <directionalLight
        ref={rimLightRef}
        position={[boardCenter.x + 10, 11, boardCenter.z + 10]}
        intensity={lightingParams.rimLightIntensity}
        color="#00d9f5"
      />

      {/* Sky/ground hemisphere fill */}
      <hemisphereLight args={['#38bdf8', '#020617', 0.65]} />
    </group>
  );
};
