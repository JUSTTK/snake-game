import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface ThreeJSFloorProps {
  width: number;
  height: number;
  cellSize: number;
}

const DECK_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DECK_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec2 uGridSize;
  varying vec2 vUv;

  void main() {
    vec2 cellCoord = vUv * uGridSize;
    vec2 cellId = floor(cellCoord);
    vec2 cellUv = fract(cellCoord);
    vec2 centered = vUv - 0.5;
    float radialDist = length(centered);
    float angle = atan(centered.y, centered.x);

    // Rich dark obsidian-indigo base with subtle radial arena stadium vignette
    float checker = mod(cellId.x + cellId.y, 2.0);
    vec3 baseA = vec3(0.022, 0.048, 0.11);
    vec3 baseB = vec3(0.032, 0.068, 0.145);
    vec3 color = mix(baseA, baseB, checker);
    color += vec3(0.015, 0.035, 0.07) * (1.0 - smoothstep(0.0, 0.55, radialDist));

    // Crisp anti-aliased cell grid lines
    vec2 distToEdge = min(cellUv, 1.0 - cellUv);
    float minorLine = 1.0 - smoothstep(0.016, 0.046, min(distToEdge.x, distToEdge.y));

    // Major 5x5 tactical sector grid
    vec2 majorUv = fract(cellCoord / 5.0);
    vec2 majorDist = min(majorUv, 1.0 - majorUv);
    float majorLine = 1.0 - smoothstep(0.005, 0.015, min(majorDist.x, majorDist.y));

    // Glowing circuit intersection nodes
    float cornerDot = 1.0 - smoothstep(0.045, 0.10, length(distToEdge));

    // Central Cyber-Stadium Reactor Emblem (concentric rings + rotating segmented dial)
    float ringOuter = exp(-abs(radialDist - 0.22) * 120.0);
    float ringInner = exp(-abs(radialDist - 0.11) * 140.0);
    float segMask = smoothstep(0.15, 0.35, sin(angle * 8.0 + uTime * 0.9));
    float ringDashed = exp(-abs(radialDist - 0.165) * 130.0) * segMask;

    // Central cross-axis tactical lanes
    float axisX = exp(-abs(centered.y) * 160.0) * smoothstep(0.11, 0.22, radialDist);
    float axisY = exp(-abs(centered.x) * 160.0) * smoothstep(0.11, 0.22, radialDist);

    // Corner diagonal boost-zone chevrons
    float cornerMask = smoothstep(0.46, 0.64, radialDist);
    float diagPattern = sin((abs(centered.x) + abs(centered.y)) * 42.0 - uTime * 3.0) * 0.5 + 0.5;
    float cornerChevron = cornerMask * pow(diagPattern, 4.0) * 0.35;

    // Animated radial radar pulse wave
    float pulseWave = sin(radialDist * 20.0 - uTime * 2.4) * 0.5 + 0.5;
    pulseWave = pow(pulseWave, 7.0) * 0.5;

    // Rotating radar sweep sector
    float sweepAngle = mod(angle - uTime * 0.75, 6.28318);
    float sweepBeam = exp(-sweepAngle * 5.0) * 0.16 * smoothstep(0.05, 0.45, radialDist);

    // Outer arena glowing perimeter rim
    vec2 edgeDist = min(vUv, 1.0 - vUv);
    float rimGlow = exp(-min(edgeDist.x, edgeDist.y) * 20.0) * 0.7;

    vec3 cyan = vec3(0.0, 0.88, 1.0);
    vec3 emerald = vec3(0.0, 0.98, 0.64);
    vec3 violet = vec3(0.66, 0.33, 0.98);
    vec3 deepCyan = vec3(0.04, 0.38, 0.64);

    color += deepCyan * minorLine * 0.58;
    color += cyan * majorLine * 0.75;
    color += emerald * cornerDot * 0.3;
    color += cyan * (ringOuter * 0.85 + ringInner * 0.75);
    color += emerald * ringDashed * 0.85;
    color += mix(cyan, violet, 0.35) * (axisX + axisY) * 0.45;
    color += violet * cornerChevron;
    color += cyan * (pulseWave * (0.28 + minorLine * 0.95));
    color += emerald * sweepBeam;
    color += mix(cyan, emerald, 0.45) * rimGlow;

    gl_FragColor = vec4(color, 0.96);
  }
`;

const WALL_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WALL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    float scan = sin(vUv.y * 44.0 - uTime * 5.5) * 0.5 + 0.5;
    float stream = sin(vUv.x * 28.0 + uTime * 2.8) * 0.5 + 0.5;
    float bottomEdge = exp(-vUv.y * 5.2);
    float topEdge = exp(-(1.0 - vUv.y) * 9.5);

    vec3 cyan = vec3(0.0, 0.88, 1.0);
    vec3 emerald = vec3(0.0, 0.98, 0.65);
    vec3 col = mix(cyan, emerald, stream * 0.35 + topEdge * 0.5);

    float alpha = 0.14 + scan * 0.12 + bottomEdge * 0.44 + topEdge * 0.58;
    gl_FragColor = vec4(col * (1.15 + topEdge * 0.85), clamp(alpha, 0.0, 0.88));
  }
`;

export const ThreeJSFloor: React.FC<ThreeJSFloorProps> = ({ width, height, cellSize }) => {
  const boardWidth = width * cellSize;
  const boardHeight = height * cellSize;
  const centerX = boardWidth / 2;
  const centerZ = boardHeight / 2;
  const wallHeight = cellSize * 0.78;
  const railThickness = cellSize * 0.28;

  const deckUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uGridSize: { value: new THREE.Vector2(width, height) },
    }),
    [width, height]
  );

  const wallUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
    }),
    []
  );

  const pylonRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const pylonCrystalRefs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    deckUniforms.uTime.value = t;
    wallUniforms.uTime.value = t;

    pylonRingRefs.current.forEach((ring, i) => {
      if (ring) {
        ring.position.y = cellSize * 1.1 + Math.sin(t * 2.4 + i * 1.57) * (cellSize * 0.28);
        ring.rotation.z = t * 1.6;
      }
    });

    pylonCrystalRefs.current.forEach((crystal, i) => {
      if (crystal) {
        crystal.rotation.y = t * 1.8 + i;
        crystal.position.y = cellSize * 2.25 + Math.sin(t * 3.0 + i) * (cellSize * 0.12);
      }
    });
  });

  const corners: [number, number][] = [
    [-cellSize * 0.32, -cellSize * 0.32],
    [boardWidth + cellSize * 0.32, -cellSize * 0.32],
    [-cellSize * 0.32, boardHeight + cellSize * 0.32],
    [boardWidth + cellSize * 0.32, boardHeight + cellSize * 0.32],
  ];

  // Mid-wall energy gate emitters (N, S, W, E)
  const midGates: { pos: [number, number, number]; rotY: number }[] = [
    { pos: [centerX, 0, -cellSize * 0.28], rotY: 0 },
    { pos: [centerX, 0, boardHeight + cellSize * 0.28], rotY: Math.PI },
    { pos: [-cellSize * 0.28, 0, centerZ], rotY: Math.PI / 2 },
    { pos: [boardWidth + cellSize * 0.28, 0, centerZ], rotY: -Math.PI / 2 },
  ];

  return (
    <group>
      {/* Multi-tier Obsidian-Titanium Stadium Deck Chassis */}
      <mesh position={[centerX, -cellSize * 0.36, centerZ]} receiveShadow>
        <boxGeometry
          args={[boardWidth + cellSize * 1.9, cellSize * 0.64, boardHeight + cellSize * 1.9]}
        />
        <meshStandardMaterial color="#050b18" roughness={0.32} metalness={0.85} />
      </mesh>

      {/* Lower stepped armor skirt */}
      <mesh position={[centerX, -cellSize * 0.85, centerZ]}>
        <boxGeometry
          args={[boardWidth + cellSize * 0.9, cellSize * 0.38, boardHeight + cellSize * 0.9]}
        />
        <meshStandardMaterial color="#081226" roughness={0.35} metalness={0.82} />
      </mesh>

      {/* Glowing under-chassis neon trim ring */}
      <mesh position={[centerX, -cellSize * 0.69, centerZ]}>
        <boxGeometry
          args={[boardWidth + cellSize * 1.65, cellSize * 0.08, boardHeight + cellSize * 1.65]}
        />
        <meshBasicMaterial color="#00d9f5" toneMapped={false} />
      </mesh>

      {/* Shadow-receiving deck plane beneath GLSL grid */}
      <mesh position={[centerX, -0.015, centerZ]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[boardWidth, boardHeight]} />
        <meshStandardMaterial color="#071124" roughness={0.4} metalness={0.65} />
      </mesh>

      {/* Holographic Cyber-Stadium Deck Shader */}
      <mesh position={[centerX, 0.004, centerZ]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[boardWidth, boardHeight]} />
        <shaderMaterial
          vertexShader={DECK_VERTEX_SHADER}
          fragmentShader={DECK_FRAGMENT_SHADER}
          uniforms={deckUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Armored Perimeter Containment Rails */}
      {[
        { pos: [-cellSize * 0.24, cellSize * 0.1, centerZ] as [number, number, number], size: [railThickness, cellSize * 0.24, boardHeight + cellSize * 0.72] as [number, number, number] },
        { pos: [boardWidth + cellSize * 0.24, cellSize * 0.1, centerZ] as [number, number, number], size: [railThickness, cellSize * 0.24, boardHeight + cellSize * 0.72] as [number, number, number] },
        { pos: [centerX, cellSize * 0.1, -cellSize * 0.24] as [number, number, number], size: [boardWidth + cellSize * 0.72, cellSize * 0.24, railThickness] as [number, number, number] },
        { pos: [centerX, cellSize * 0.1, boardHeight + cellSize * 0.24] as [number, number, number], size: [boardWidth + cellSize * 0.72, cellSize * 0.24, railThickness] as [number, number, number] },
      ].map((rail, idx) => (
        <mesh key={`rail-${idx}`} position={rail.pos} castShadow receiveShadow>
          <boxGeometry args={rail.size} />
          <meshStandardMaterial color="#0f1d36" roughness={0.25} metalness={0.9} />
        </mesh>
      ))}

      {/* Holographic Forcefield Energy Walls */}
      {[
        { pos: [-cellSize * 0.14, wallHeight / 2 + 0.08, centerZ] as [number, number, number], rot: [0, Math.PI / 2, 0] as [number, number, number], len: boardHeight + cellSize * 0.28 },
        { pos: [boardWidth + cellSize * 0.14, wallHeight / 2 + 0.08, centerZ] as [number, number, number], rot: [0, -Math.PI / 2, 0] as [number, number, number], len: boardHeight + cellSize * 0.28 },
        { pos: [centerX, wallHeight / 2 + 0.08, -cellSize * 0.14] as [number, number, number], rot: [0, 0, 0] as [number, number, number], len: boardWidth + cellSize * 0.28 },
        { pos: [centerX, wallHeight / 2 + 0.08, boardHeight + cellSize * 0.14] as [number, number, number], rot: [0, Math.PI, 0] as [number, number, number], len: boardWidth + cellSize * 0.28 },
      ].map((wall, idx) => (
        <mesh key={`forcefield-${idx}`} position={wall.pos} rotation={wall.rot}>
          <planeGeometry args={[wall.len, wallHeight]} />
          <shaderMaterial
            vertexShader={WALL_VERTEX_SHADER}
            fragmentShader={WALL_FRAGMENT_SHADER}
            uniforms={wallUniforms}
            transparent
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}

      {/* Glowing Top Laser Perimeter Rails */}
      {[
        { pos: [-cellSize * 0.14, wallHeight + 0.08, centerZ] as [number, number, number], size: [0.05, 0.05, boardHeight + cellSize * 0.4] as [number, number, number] },
        { pos: [boardWidth + cellSize * 0.14, wallHeight + 0.08, centerZ] as [number, number, number], size: [0.05, 0.05, boardHeight + cellSize * 0.4] as [number, number, number] },
        { pos: [centerX, wallHeight + 0.08, -cellSize * 0.14] as [number, number, number], size: [boardWidth + cellSize * 0.4, 0.05, 0.05] as [number, number, number] },
        { pos: [centerX, wallHeight + 0.08, boardHeight + cellSize * 0.14] as [number, number, number], size: [boardWidth + cellSize * 0.4, 0.05, 0.05] as [number, number, number] },
      ].map((beam, idx) => (
        <mesh key={`beam-${idx}`} position={beam.pos}>
          <boxGeometry args={beam.size} />
          <meshBasicMaterial color="#00f0ff" toneMapped={false} />
        </mesh>
      ))}

      {/* 4 Mid-Wall Cybernetic Energy Gate Emitters */}
      {midGates.map((gate, idx) => (
        <group key={`gate-${idx}`} position={gate.pos} rotation={[0, gate.rotY, 0]}>
          {[-1, 1].map((side) => (
            <mesh key={`pillar-${side}`} position={[side * cellSize * 0.9, cellSize * 0.55, 0]}>
              <boxGeometry args={[cellSize * 0.24, cellSize * 1.1, cellSize * 0.28]} />
              <meshStandardMaterial color="#0d1b33" roughness={0.25} metalness={0.88} />
            </mesh>
          ))}
          {/* Top connecting gate arch */}
          <mesh position={[0, cellSize * 1.15, 0]}>
            <boxGeometry args={[cellSize * 2.1, cellSize * 0.18, cellSize * 0.3]} />
            <meshStandardMaterial color="#0d1b33" roughness={0.25} metalness={0.88} />
          </mesh>
          {/* Glowing neon gate status bar */}
          <mesh position={[0, cellSize * 1.15, cellSize * 0.16]}>
            <boxGeometry args={[cellSize * 1.5, cellSize * 0.07, cellSize * 0.04]} />
            <meshBasicMaterial color="#00f5a0" toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* 4 Tall Cyberpunk Corner Reactor Towers + Sky-Beams */}
      {corners.map(([cx, cz], idx) => (
        <group key={`pylon-${idx}`} position={[cx, 0, cz]}>
          {/* Heavy hexagonal base pedestal */}
          <mesh position={[0, cellSize * 0.2, 0]}>
            <cylinderGeometry args={[cellSize * 0.46, cellSize * 0.56, cellSize * 0.42, 6]} />
            <meshStandardMaterial color="#091326" roughness={0.28} metalness={0.9} />
          </mesh>
          {/* Tall armored reactor spire */}
          <mesh position={[0, cellSize * 1.1, 0]} castShadow>
            <cylinderGeometry args={[cellSize * 0.22, cellSize * 0.34, cellSize * 1.9, 6]} />
            <meshStandardMaterial color="#0c1930" roughness={0.24} metalness={0.92} />
          </mesh>
          {/* Vertical glowing energy conduit strip */}
          <mesh position={[0, cellSize * 1.1, 0]}>
            <cylinderGeometry args={[cellSize * 0.25, cellSize * 0.36, cellSize * 1.55, 6, 1, true]} />
            <meshBasicMaterial
              color="#00d9f5"
              wireframe
              transparent
              opacity={0.35}
              toneMapped={false}
            />
          </mesh>
          {/* Levitating rotating plasma crystal */}
          <mesh
            ref={(el) => {
              pylonCrystalRefs.current[idx] = el;
            }}
            position={[0, cellSize * 2.25, 0]}
          >
            <octahedronGeometry args={[cellSize * 0.22, 0]} />
            <meshBasicMaterial color="#00f5a0" toneMapped={false} />
          </mesh>
          {/* Animated hovering holo-ring */}
          <mesh
            ref={(el) => {
              pylonRingRefs.current[idx] = el;
            }}
            position={[0, cellSize * 1.1, 0]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <torusGeometry args={[cellSize * 0.44, cellSize * 0.035, 8, 28]} />
            <meshBasicMaterial color="#00d9f5" toneMapped={false} />
          </mesh>
          {/* Volumetric vertical sky-beam */}
          <mesh position={[0, cellSize * 6.5, 0]}>
            <cylinderGeometry args={[cellSize * 0.06, cellSize * 0.32, cellSize * 9.5, 12, 1, true]} />
            <meshBasicMaterial
              color={idx % 2 === 0 ? '#00d9f5' : '#00f5a0'}
              transparent
              opacity={0.11}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};
