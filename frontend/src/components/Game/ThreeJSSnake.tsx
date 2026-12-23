import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Direction, Snake } from '../../types/game';
import { getLivery } from '../../utils/livery';
import { ViperBody, ViperHead } from './Viper';

interface ThreeJSSnakeProps {
  snake: Snake;
  cellSize: number;
  showLight?: boolean;
  tickIntervalMs?: number;
  paused?: boolean;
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
  const duration = snake.slowed ? (tickIntervalMs ? tickIntervalMs * 2 : 250) : (tickIntervalMs ?? 150);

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

  if (!snake.body.length) return null;
  return (
    <group scale={cellSize}>
      <ViperBody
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
