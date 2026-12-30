import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Direction, Point, Snake } from '../../types/game';
import { getLivery } from '../../utils/livery';
import { ParticleEffect } from './ParticleEffect';
import { ViperBody, ViperHead } from './Viper';

interface ThreeJSSnakeProps {
  snake: Snake;
  cellSize: number;
  showLight?: boolean;
  tickIntervalMs?: number;
  paused?: boolean;
  highlight?: boolean;
  particles?: boolean;
  shieldBroken?: boolean;
  streak?: number;
}

// The server immediately frees eliminated cells. Scatter the armor once instead
// of leaving a stationary snake that looks solid in the middle of the arena.
function ArmorBurst({ body, shield = false }: { body: Point[]; shield?: boolean }) {
  const origin = useRef(body);
  const plates = useRef<THREE.InstancedMesh>(null);
  const pose = useMemo(() => new THREE.Object3D(), []);
  const elapsed = useRef(0);
  const count = shield ? 14 : Math.min(84, origin.current.length * 7);
  useFrame((_, dt) => {
    const mesh = plates.current;
    if (!mesh || !mesh.visible) return;
    const t = elapsed.current += Math.min(0.05, dt);
    if (t >= 0.67) {
      mesh.visible = false;
      return;
    }
    for (let i = 0; i < count; i++) {
      const cell = origin.current[shield ? 0 : Math.floor(i * origin.current.length / count)];
      const angle = 2.4 * i;
      const travel = (shield ? 0.58 : 0.12) + t * (0.85 + (i % 5) * 0.25);
      const height = 0.44 + (1.2 + (i % 6) * 0.53) * t - 8.2 * t * t;
      const size = (shield ? 0.11 : 0.19) * (1 - t / 0.67);
      pose.position.set(cell.x + 0.5 + Math.cos(angle) * travel, Math.max(size, height),
        cell.y + 0.5 + Math.sin(angle) * travel);
      pose.rotation.set(angle + 9 * t, 5 * t, angle - 11 * t);
      pose.scale.set(size, size * 0.42, size * 1.6);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={plates} args={[undefined, undefined, count]} frustumCulled={false}>
      <octahedronGeometry args={[1]} />
      <meshStandardMaterial color={shield ? '#ffe99c' : '#acbfd5'} metalness={0.55}
        roughness={0.32} emissive={shield ? '#ffb21f' : '#4b1821'} />
    </instancedMesh>
  );
}

const yaw: Record<Direction, number> = { DOWN: 0, UP: Math.PI, RIGHT: Math.PI / 2, LEFT: -Math.PI / 2 };
const blendBase = new THREE.Color('#dbe8f5');
const scratchColor = new THREE.Color();

export const ThreeJSSnake: React.FC<ThreeJSSnakeProps> = React.memo(({
  snake,
  cellSize,
  showLight = true,
  tickIntervalMs,
  paused = false,
  highlight = false,
  particles = false,
  shieldBroken = false,
  streak = 0,
}) => {
  const head = useRef<THREE.Group>(null);
  const shield = useRef<THREE.Mesh>(null);
  const target = useRef(snake.body);
  const previous = useRef(snake.body);
  const movedAt = useRef(-Infinity);
  const alpha = useRef(1);
  const heading = useRef(yaw[snake.direction]);
  const alive = snake.alive !== false;
  const accent = !alive
    ? '#515a69'
    : snake.shielded
      ? '#ffc44f'
      : snake.slowed
        ? '#62daff'
        : snake.color || '#35ffe1';
  const paint = useMemo(() => {
    if (!alive) return '#343842';
    if (snake.id === 'single-player') return getLivery().paint;
    return scratchColor.set(snake.color || '#35ffe1').lerp(blendBase, 0.43).getStyle();
  }, [alive, snake.id, snake.color]);
  const duration = tickIntervalMs ?? (snake.slowed ? 250 : 150);

  useLayoutEffect(() => {
    const next = snake.body;
    const last = target.current;
    const distance =
      last[0] && next[0] ? Math.abs(last[0].x - next[0].x) + Math.abs(last[0].y - next[0].y) : Infinity;
    // A repeated room snapshot (pause, turn or slow tick) must not restart a glide.
    if (
      !distance &&
      last.length === next.length &&
      last.every((p, i) => p.x === next[i].x && p.y === next[i].y)
    )
      return;
    const glide = distance === 1 && next.length <= last.length + 1;
    previous.current = glide ? last : next;
    target.current = next;
    movedAt.current = glide ? performance.now() : -Infinity;
    if (!glide) heading.current = yaw[snake.direction];
  }, [snake.body, snake.direction]);

  // Quadratic corner cuts keep armor linked even at right angles. The head
  // stays on its exact logical path and the tip never extends past the tail.
  const sample = useCallback((d: number, out: THREE.Vector3, t: number) => {
    const body = target.current;
    const old = previous.current;
    const last = body.length - 1;
    const i = Math.min(last, Math.max(0, Math.round(d)));
    const k = THREE.MathUtils.clamp(d - i, -0.5, 0.5);
    const a = i === 0 ? 0 : 0.5 * (0.5 - k) ** 2;
    const b = i === last ? 0 : 0.5 * (0.5 + k) ** 2;
    const mid = 1 - a - b;
    const p = body[i],
      l = body[i - 1] ?? p,
      r = body[i + 1] ?? p;
    const s = old[i] ?? old[old.length - 1],
      u = old[i - 1] ?? s,
      v = old[i + 1] ?? s;
    const f = alpha.current;
    const x = (u.x * a + s.x * mid + v.x * b) * (1 - f) + (l.x * a + p.x * mid + r.x * b) * f;
    const z = (u.y * a + s.y * mid + v.y * b) * (1 - f) + (l.y * a + p.y * mid + r.y * b) * f;
    const taper = Math.min(1, 0.23 + (last - d) / 2.3);
    out.set(x + 0.5, 0.097 + 0.32 * taper + 0.014 * Math.sin(t * 4 - d * 1.4), z + 0.5);
    if (d === 0) out.y = 0.46 + 0.014 * Math.sin(t * 4);
  }, []);

  useFrame(({ clock }, delta) => {
    if (!head.current || !target.current.length) return;
    if (paused) return;
    alpha.current = THREE.MathUtils.clamp((performance.now() - movedAt.current) / duration, 0, 1);
    sample(0, head.current.position, clock.elapsedTime);
    const diff = yaw[snake.direction] - heading.current;
    heading.current += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-23 * delta));
    head.current.rotation.y = heading.current;
    head.current.rotation.z = -0.13 * Math.sin(diff);
    if (shield.current) shield.current.rotation.y = clock.elapsedTime * 0.8;
  }, -2);

  const x = snake.body[0]?.x;
  const z = snake.body[0]?.y;
  const blast = useMemo<[number, number, number]>(() => [x + 0.5, 0.43, z + 0.5], [x, z]);
  if (!snake.body.length) return null;
  if (!alive && snake.id !== 'single-player') {
    return particles ? (
      <group scale={cellSize}>
        <ArmorBurst body={snake.body} />
        <ParticleEffect position={blast} type="death" isActive />
      </group>
    ) : null;
  }
  return (
    <group scale={cellSize}>
      {particles && shieldBroken && <ArmorBurst body={snake.body} shield />}
      {particles && !alive && !snake.obstacle_hit && <ParticleEffect position={blast} type="death" isActive />}
      <ViperBody
        streak={streak}
        sample={sample}
        length={snake.body.length - 1}
        accent={accent}
        paint={paint}
        floor
        active={alive && !paused}
      />
      <group ref={head}>
        <group scale={0.88}>
          <ViperHead paint={paint} accent={accent} score={snake.score} paused={!alive || paused} />
        </group>
        {showLight && alive && (
          <pointLight position={[0, 0.51, 0.34]} color={accent} intensity={1.6} distance={3.9} />
        )}
        {alive && highlight && (
          <group position={[0, -0.415, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            {[0, Math.PI].map((a) => (
              <mesh key={a} rotation={[0, 0, a]}>
                <ringGeometry args={[0.78, 0.84, 22, 1, -1.04, 2.08]} />
                <meshBasicMaterial color={accent} toneMapped={false} transparent opacity={0.94} />
              </mesh>
            ))}
          </group>
        )}
        {snake.shielded && (
          <mesh ref={shield}>
            <icosahedronGeometry args={[0.8, 1]} />
            <meshBasicMaterial wireframe color="#ffcb58" transparent opacity={0.52} depthWrite={false} />
          </mesh>
        )}
        {snake.slowed && (
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.68, 0.025, 8, 32]} />
            <meshBasicMaterial color="#79eaff" toneMapped={false} />
          </mesh>
        )}
      </group>
    </group>
  );
});
