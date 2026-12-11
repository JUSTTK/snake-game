import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Direction, Point, Snake } from '../../types/game';

interface ThreeJSSnakeProps {
  snake: Snake;
  cellSize: number;
  showLight?: boolean;
  tickIntervalMs?: number;
}

const getDirectionRotationY = (direction: Direction): number => {
  switch (direction) {
    case 'DOWN':
      return 0;
    case 'UP':
      return Math.PI;
    case 'RIGHT':
      return Math.PI / 2;
    case 'LEFT':
      return -Math.PI / 2;
    default:
      return Math.PI / 2;
  }
};

const lerpAngle = (current: number, target: number, t: number): number => {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
};

export const ThreeJSSnake: React.FC<ThreeJSSnakeProps> = ({
  snake,
  cellSize,
  showLight = true,
  tickIntervalMs,
}) => {
  const segmentRefs = useRef<(THREE.Group | null)[]>([]);
  const jointRefs = useRef<(THREE.Mesh | null)[]>([]);
  const spineRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const shieldOuterRef = useRef<THREE.Mesh>(null);
  const shieldInnerRef = useRef<THREE.Mesh>(null);
  const cryoRingRef = useRef<THREE.Mesh>(null);

  // Interpolation state for silky-smooth 60 FPS gliding between 150ms grid ticks
  const prevBodyRef = useRef<Point[]>(snake.body ?? []);
  const targetBodyRef = useRef<Point[]>(snake.body ?? []);
  const moveStartRef = useRef<number>(performance.now());
  const headYawRef = useRef<number>(getDirectionRotationY(snake.direction));
  const interpPosRef = useRef<{ x: number; z: number }[]>([]);

  const bodySignature = useMemo(() => {
    if (!snake.body || snake.body.length === 0) return '';
    const h = snake.body[0];
    const t = snake.body[snake.body.length - 1];
    return `${snake.body.length}:${h.x},${h.y}:${t.x},${t.y}`;
  }, [snake.body]);

  useEffect(() => {
    const nextBody = snake.body ?? [];
    const prevTarget = targetBodyRef.current;

    // Detect teleport/restart (head jumped > 2 cells) -> snap immediately without stretching
    const jumped =
      prevTarget.length === 0 ||
      nextBody.length === 0 ||
      Math.abs(nextBody[0].x - prevTarget[0].x) + Math.abs(nextBody[0].y - prevTarget[0].y) > 2;

    prevBodyRef.current = jumped ? nextBody : prevTarget;
    targetBodyRef.current = nextBody;
    moveStartRef.current = performance.now();
  }, [bodySignature, snake.body]);

  const energyColor = useMemo(() => {
    if (snake.shielded) return '#fbbf24';
    if (snake.slowed) return '#38bdf8';
    return snake.color || '#00f5a0';
  }, [snake.shielded, snake.slowed, snake.color]);

  const armorColor = useMemo(() => {
    if (snake.shielded) return '#271e0a';
    if (snake.slowed) return '#0b1e33';
    return '#0d192e';
  }, [snake.shielded, snake.slowed]);

  const stepDurationMs = snake.slowed
    ? tickIntervalMs
      ? tickIntervalMs * 2
      : 250
    : (tickIntervalMs ?? 150);
  const targetHeadYaw = getDirectionRotationY(snake.direction);

  useFrame((state, delta) => {
    const now = performance.now();
    const t = state.clock.elapsedTime;
    const rawAlpha = Math.min(Math.max((now - moveStartRef.current) / stepDurationMs, 0), 1);
    const prevBody = prevBodyRef.current;
    const targetBody = targetBodyRef.current;
    const len = targetBody.length;

    // Smoothly rotate head yaw toward current direction
    headYawRef.current = lerpAngle(headYawRef.current, targetHeadYaw, Math.min(1, delta * 18));

    // Interpolate all segment world coordinates at 60 FPS
    if (interpPosRef.current.length !== len) {
      interpPosRef.current = Array.from({ length: len }, () => ({ x: 0, z: 0 }));
    }

    for (let i = 0; i < len; i++) {
      const targetPt = targetBody[i];
      // For segment i, its previous grid cell is prevBody[i] (or last prev segment if newly grown)
      const prevPt =
        i < prevBody.length ? prevBody[i] : prevBody[prevBody.length - 1] ?? targetPt;

      const wx = (prevPt.x + (targetPt.x - prevPt.x) * rawAlpha) * cellSize + cellSize / 2;
      const wz = (prevPt.y + (targetPt.y - prevPt.y) * rawAlpha) * cellSize + cellSize / 2;

      interpPosRef.current[i].x = wx;
      interpPosRef.current[i].z = wz;

      const group = segmentRefs.current[i];
      if (group) {
        group.position.x = wx;
        group.position.z = wz;

        if (i === 0) {
          group.rotation.y = headYawRef.current;
        } else {
          const prevSeg = interpPosRef.current[i - 1];
          const dx = prevSeg.x - wx;
          const dz = prevSeg.z - wz;
          if (dx * dx + dz * dz > 0.0001) {
            group.rotation.y = Math.atan2(dx, dz);
          }
        }
      }

      // Update articulated glowing joint connecting segment i to segment i-1
      if (i > 0) {
        const joint = jointRefs.current[i];
        if (joint) {
          const prevSeg = interpPosRef.current[i - 1];
          joint.position.x = (prevSeg.x + wx) * 0.5;
          joint.position.z = (prevSeg.z + wz) * 0.5;
          const dx = prevSeg.x - wx;
          const dz = prevSeg.z - wz;
          if (dx * dx + dz * dz > 0.0001) {
            joint.rotation.y = Math.atan2(dx, dz);
          }
        }
      }
    }

    // Traveling bio-energy pulse down the mecha spine
    for (let i = 0; i < len; i++) {
      const mat = spineRefs.current[i];
      if (mat) {
        const wave = Math.sin(t * 7.0 - i * 0.55) * 0.5 + 0.5;
        mat.emissiveIntensity = (i === 0 ? 1.5 : 0.9) + wave * 1.1;
      }
    }

    if (shieldOuterRef.current) {
      shieldOuterRef.current.rotation.y = t * 1.4;
      shieldOuterRef.current.rotation.x = t * 0.7;
    }
    if (shieldInnerRef.current) {
      shieldInnerRef.current.rotation.y = -t * 1.1;
      shieldInnerRef.current.rotation.z = t * 0.5;
    }
    if (cryoRingRef.current) {
      cryoRingRef.current.rotation.z = t * 2.2;
    }
  });

  if (!snake.body || snake.body.length === 0) {
    return null;
  }

  return (
    <group>
      {snake.body.map((segment: Point, index: number) => {
        const initX = segment.x * cellSize + cellSize / 2;
        const initZ = segment.y * cellSize + cellSize / 2;
        const isHead = index === 0;
        const isTail = index === snake.body.length - 1 && snake.body.length > 1;

        const taper = isHead
          ? 1.04
          : isTail
            ? 0.62
            : Math.max(0.74, 0.96 - (index / Math.max(snake.body.length, 8)) * 0.22);

        const segWidth = cellSize * 0.76 * taper;
        const segHeight = cellSize * (isHead ? 0.62 : isTail ? 0.36 : 0.5);

        return (
          <React.Fragment key={`${snake.id || 'snake'}-${index}`}>
            {/* Articulated glowing energy joint between consecutive segments */}
            {index > 0 && (
              <mesh
                ref={(el) => {
                  jointRefs.current[index] = el;
                }}
                position={[initX, cellSize * 0.22, initZ]}
              >
                <boxGeometry args={[segWidth * 0.44, segHeight * 0.4, cellSize * 0.42]} />
                <meshStandardMaterial
                  color={energyColor}
                  emissive={energyColor}
                  emissiveIntensity={1.1}
                  roughness={0.2}
                  metalness={0.6}
                  toneMapped={false}
                />
              </mesh>
            )}

            <group
              ref={(el) => {
                segmentRefs.current[index] = el;
              }}
              position={[initX, segHeight / 2 + 0.04, initZ]}
            >
              {isHead ? (
                /* ===== CYBER-MECHA VIPER HEAD ===== */
                <group>
                  {/* Main sculpted armored cockpit hull */}
                  <mesh castShadow receiveShadow>
                    <boxGeometry args={[segWidth * 1.0, segHeight, segWidth * 1.1]} />
                    <meshStandardMaterial
                      color={armorColor}
                      roughness={0.22}
                      metalness={0.86}
                    />
                  </mesh>

                  {/* Upper beveled armor canopy */}
                  <mesh position={[0, segHeight * 0.32, -segWidth * 0.05]}>
                    <boxGeometry args={[segWidth * 0.78, segHeight * 0.42, segWidth * 0.86]} />
                    <meshStandardMaterial
                      color="#132340"
                      roughness={0.18}
                      metalness={0.9}
                    />
                  </mesh>

                  {/* Glowing dorsal energy crest */}
                  <mesh position={[0, segHeight * 0.54, -segWidth * 0.06]}>
                    <boxGeometry args={[segWidth * 0.22, segHeight * 0.14, segWidth * 0.76]} />
                    <meshStandardMaterial
                      ref={(el) => {
                        spineRefs.current[0] = el;
                      }}
                      color={energyColor}
                      emissive={energyColor}
                      emissiveIntensity={1.8}
                      toneMapped={false}
                    />
                  </mesh>

                  {/* Wrap-around Cyber-Visor LED Strip (front face +Z) */}
                  <mesh position={[0, segHeight * 0.08, segWidth * 0.56]}>
                    <boxGeometry args={[segWidth * 0.82, segHeight * 0.24, cellSize * 0.06]} />
                    <meshStandardMaterial
                      color="#ecfeff"
                      emissive={snake.shielded ? '#fde68a' : '#00f0ff'}
                      emissiveIntensity={2.4}
                      toneMapped={false}
                    />
                  </mesh>

                  {/* Left & Right Swept-Back Stabilizer Fins */}
                  {[-1, 1].map((side) => (
                    <group key={`fin-${side}`}>
                      <mesh
                        position={[side * segWidth * 0.54, 0, -segWidth * 0.14]}
                        rotation={[0, side * -0.22, side * 0.15]}
                      >
                        <boxGeometry args={[cellSize * 0.12, segHeight * 0.34, segWidth * 0.62]} />
                        <meshStandardMaterial color={armorColor} roughness={0.2} metalness={0.9} />
                      </mesh>
                      <mesh
                        position={[side * segWidth * 0.58, segHeight * 0.04, -segWidth * 0.14]}
                        rotation={[0, side * -0.22, side * 0.15]}
                      >
                        <boxGeometry args={[cellSize * 0.035, segHeight * 0.1, segWidth * 0.56]} />
                        <meshStandardMaterial
                          color={energyColor}
                          emissive={energyColor}
                          emissiveIntensity={1.6}
                          toneMapped={false}
                        />
                      </mesh>
                    </group>
                  ))}

                  {/* Smoothly gliding head illumination */}
                  {showLight && snake.alive !== false && (
                    <pointLight
                      position={[0, cellSize * 0.7, 0]}
                      color={energyColor}
                      intensity={1.5 + Math.min(snake.body.length * 0.04, 1.0)}
                      distance={cellSize * 4.8}
                      decay={2}
                    />
                  )}

                  {/* Holographic Hexagonal Energy Shield Dome */}
                  {snake.shielded && (
                    <group>
                      <mesh ref={shieldOuterRef}>
                        <icosahedronGeometry args={[cellSize * 0.82, 1]} />
                        <meshStandardMaterial
                          color="#fde68a"
                          emissive="#fbbf24"
                          emissiveIntensity={1.4}
                          wireframe
                          transparent
                          opacity={0.55}
                          toneMapped={false}
                        />
                      </mesh>
                      <mesh ref={shieldInnerRef}>
                        <sphereGeometry args={[cellSize * 0.74, 16, 16]} />
                        <meshStandardMaterial
                          color="#fbbf24"
                          emissive="#f59e0b"
                          emissiveIntensity={0.6}
                          transparent
                          opacity={0.14}
                          depthWrite={false}
                        />
                      </mesh>
                    </group>
                  )}

                  {/* Cryo-Stasis Ring when Slowed */}
                  {snake.slowed && (
                    <mesh
                      ref={cryoRingRef}
                      position={[0, -segHeight * 0.22, 0]}
                      rotation={[Math.PI / 2, 0, 0]}
                    >
                      <torusGeometry args={[cellSize * 0.68, cellSize * 0.035, 8, 24]} />
                      <meshStandardMaterial
                        color="#7dd3fc"
                        emissive="#38bdf8"
                        emissiveIntensity={1.8}
                        toneMapped={false}
                      />
                    </mesh>
                  )}
                </group>
              ) : (
                /* ===== ARMORED MECHA BODY / TAIL SEGMENT ===== */
                <group>
                  <mesh castShadow receiveShadow>
                    <boxGeometry args={[segWidth, segHeight, segWidth * 0.94]} />
                    <meshStandardMaterial color={armorColor} roughness={0.24} metalness={0.85} />
                  </mesh>

                  {/* Glowing dorsal energy spine */}
                  <mesh position={[0, segHeight * 0.52, 0]}>
                    <boxGeometry args={[segWidth * 0.28, segHeight * 0.14, segWidth * 0.76]} />
                    <meshStandardMaterial
                      ref={(el) => {
                        spineRefs.current[index] = el;
                      }}
                      color={energyColor}
                      emissive={energyColor}
                      emissiveIntensity={1.2}
                      toneMapped={false}
                    />
                  </mesh>

                  {/* Lateral glowing energy vents */}
                  {[-1, 1].map((side) => (
                    <mesh key={`vent-${side}`} position={[side * segWidth * 0.51, 0, 0]}>
                      <boxGeometry args={[cellSize * 0.03, segHeight * 0.26, segWidth * 0.55]} />
                      <meshStandardMaterial
                        color={energyColor}
                        emissive={energyColor}
                        emissiveIntensity={1.1}
                        toneMapped={false}
                      />
                    </mesh>
                  ))}

                  {/* Tail energy thruster core */}
                  {isTail && (
                    <mesh position={[0, 0, -segWidth * 0.52]}>
                      <sphereGeometry args={[segWidth * 0.22, 10, 10]} />
                      <meshStandardMaterial
                        color="#ffffff"
                        emissive={energyColor}
                        emissiveIntensity={2.0}
                        toneMapped={false}
                      />
                    </mesh>
                  )}
                </group>
              )}
            </group>
          </React.Fragment>
        );
      })}
    </group>
  );
};
