import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Stars } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Direction, Food, Point, Room } from '../../types/game';
import { barrierAlert } from '../../utils/barriers';
import { ArenaBarriers } from './ArenaBarriers';
import { useSettingsStore } from '../../store/settingsStore';
import { CameraController, CameraMode, ViewMode } from './CameraController';
import { BearingMarker, CoreBearing } from './CoreBearing';
import { CyberArenaEnvironment } from './CyberArenaEnvironment';
import { ThreeJSFloor } from './ThreeJSFloor';
import { ThreeJSFood } from './ThreeJSFood';
import { ThreeJSSnake } from './ThreeJSSnake';
import { ParticleEffect, type ParticleEffectProps } from './ParticleEffect';
import { PulseRing } from './PulseRing';
import { WorldLabels, type WorldLabelsProps } from './WorldLabels';
import { SnakeTrail } from './SnakeTrail';

export type CameraTargetMode = 'follow' | 'overview';
interface ThreeJSGameBoardProps extends Pick<WorldLabelsProps, 'bonus' | 'warningCell' | 'warning'> {
  streak?: number;
  shieldSaved?: boolean;
  room: Room;
  cellSize?: number;
  viewMode?: ViewMode;
  cameraMode?: CameraMode;
  allowOrbitControls?: boolean;
  focusSnakeId?: string;
  cameraTargetMode?: CameraTargetMode;
  isPreview?: boolean;
}

const direction: Record<Direction, [number, number]> = {
  UP: [0, -1],
  DOWN: [0, 1],
  LEFT: [-1, 0],
  RIGHT: [1, 0],
};

interface Burst {
  id: number;
  type: ParticleEffectProps['type'];
  position: [number, number, number];
}

function WebGLContextGuard() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const canvas = gl.domElement;
    const onLost = (event: Event) => {
      event.preventDefault();
    };
    canvas.addEventListener('webglcontextlost', onLost, false);
    return () => canvas.removeEventListener('webglcontextlost', onLost, false);
  }, [gl]);
  return null;
}

function DynamicFog({ near, far }: { near: number; far: number }) {
  const fogRef = useRef<THREE.Fog>(null);
  useEffect(() => {
    if (!fogRef.current) return;
    fogRef.current.near = near;
    fogRef.current.far = far;
  }, [near, far]);
  return <fog ref={fogRef} attach="fog" args={['#0b1527', near, far]} />;
}

function Bursts({
  foods,
  pulseRing,
  head,
  cellSize,
  playing,
  impact,
  alive,
}: {
  foods: Food[];
  pulseRing?: Point;
  head?: Point;
  cellSize: number;
  playing: boolean;
  impact?: Point;
  alive?: boolean;
}) {
  const previous = useRef(foods);
  const previousRing = useRef(pulseRing);
  const serial = useRef(0);
  const [effects, setEffects] = useState<Burst[]>([]);
  const x = impact?.x,
    y = impact?.y;
  useEffect(() => {
    if (x === undefined || y === undefined) return;
    const burst: Burst = {
      id: ++serial.current,
      type: alive ? 'special' : 'death',
      position: [(x + 0.5) * cellSize, 0.64 * cellSize, (y + 0.5) * cellSize],
    };
    setEffects((old) => old.concat(burst).slice(-8));
  }, [x, y, alive, cellSize]);
  useEffect(() => {
    const ring = previousRing.current;
    previousRing.current = pulseRing;
    // An unclaimed ring can also vanish when the next leg begins.
    if (!ring || pulseRing || !playing || head?.x !== ring.x || head.y !== ring.y) return;
    const burst: Burst = {
      id: ++serial.current,
      type: 'turn',
      position: [(ring.x + 0.5) * cellSize, 0.55 * cellSize, (ring.y + 0.5) * cellSize],
    };
    setEffects((old) => old.concat(burst).slice(-8));
  }, [pulseRing, head, cellSize, playing]);
  useEffect(() => {
    const removed = previous.current.filter(
      (old) => !foods.some((f) => f.pos.x === old.pos.x && f.pos.y === old.pos.y)
    );
    previous.current = foods;
    if (!playing || !removed.length) return;
    const bursts = removed.map(
      (food): Burst => ({
        id: ++serial.current,
        type: food.type === 'NORMAL' ? 'food' : 'special',
        position: [(food.pos.x + 0.5) * cellSize, cellSize * 0.48, (food.pos.y + 0.5) * cellSize],
      })
    );
    setEffects((old) => old.concat(bursts).slice(-8));
  }, [foods, cellSize, playing]);
  return (
    <>
      {effects.map((p) => (
        <ParticleEffect
          key={p.id}
          position={p.position}
          type={p.type}
          isActive
          onComplete={() => setEffects((old) => old.filter((b) => b.id !== p.id))}
        />
      ))}
    </>
  );
}

const City = React.memo(CyberArenaEnvironment);
const Deck = React.memo(ThreeJSFloor);
const Core = React.memo(
  ThreeJSFood,
  (a, b) =>
    a.cellSize === b.cellSize &&
    a.showLight === b.showLight &&
    a.food.type === b.food.type &&
    a.food.pos.x === b.food.pos.x &&
    a.food.pos.y === b.food.pos.y
);

export const ThreeJSGameBoard: React.FC<ThreeJSGameBoardProps> = ({
  room,
  cellSize = 1,
  viewMode = 'isometric',
  cameraMode = 'comfort',
  allowOrbitControls = false,
  focusSnakeId,
  cameraTargetMode = 'follow',
  isPreview = false,
  warning, warningCell, bonus, streak = 0, shieldSaved,
}) => {
  const { x: width, y: height } = room.map_size;
  const quality = useSettingsStore((s) => s.graphicsQuality);
  const particles = useSettingsStore((s) => s.particleEffects) && quality === 'high' && !isPreview;
  const low = isPreview || quality === 'low';
  const paused = room.game_state === 'PAUSED';
  const players = room.players ?? [];
  const focus = players.find((s) => s.id === focusSnakeId) ?? players.find((s) => s.alive !== false);
  const overview = cameraTargetMode === 'overview' || !focus?.body.length;
  const head = focus?.body[0];
  const tight = cameraMode === 'tight';
  const [dx, dz] = direction[focus?.direction ?? 'RIGHT'] ?? direction.RIGHT;
  const idle = room.game_state === 'WAITING' && room.id === 'single-player-room';
  const marker = useRef<SVGGElement>(null);
  const target = !isPreview && room.id === 'single-player-room' && room.game_state === 'PLAYING'
    ? room.foods?.[0]
    : undefined;
  const px = overview || !head ? width * 0.5 * cellSize : (head.x + 0.5 + (idle ? 0 : dx * 1.2)) * cellSize;
  const py = overview || !head ? 0 : 0.24;
  const pz = overview || !head ? height * 0.5 * cellSize : (head.y + 0.5 + (idle ? 0 : dz * 1.2)) * cellSize;
  const point = useMemo<[number, number, number]>(() => [px, py, pz], [px, py, pz]);
  const span = overview
    ? Math.max(width, height) * 1.2
    : (tight ? 6.1 : 8.9) + Math.min(4, (focus?.body.length ?? 0) * 0.074);
  const hazard = useMemo(() => barrierAlert(room, focus), [room, focus]);
  const gl = useMemo(
    () => ({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance' as const,
      toneMapping: THREE.ACESFilmicToneMapping,
      toneMappingExposure: 1.04,
    }),
    []
  );

  const board = (
    <Canvas
      dpr={[1, low ? 1 : quality === 'medium' ? 1.2 : 1.65]}
      gl={gl}
      camera={{ fov: 34, near: 0.1, far: 300 }}
    >
      <WebGLContextGuard />
      <WorldLabels warningCell={warningCell} warning={warning} bonus={bonus} ring={room.pulseRing} cellSize={cellSize} />
      {target && <CoreBearing marker={marker} food={target} cellSize={cellSize} />}
      <color attach="background" args={['#080e1b']} />
      {/* The overhead camera retreats much farther on portrait screens. */}
      {viewMode !== 'top' && <DynamicFog near={Math.max(32, span * 2.4)} far={Math.max(90, span * 4)} />}
      <CameraController
        width={width}
        height={height}
        cellSize={cellSize}
        viewMode={viewMode}
        cameraMode={cameraMode}
        preparing={idle}
        focusPoint={point}
        visibleSpan={span * cellSize}
        allowOrbitControls={allowOrbitControls}
      />
      <hemisphereLight args={['#d1ebff', '#394b69', 1.3]} />
      <directionalLight position={[-5, 9, 3]} color="#fff1e4" intensity={3.45} />
      <directionalLight position={[4, 2, -4]} color="#77bdff" intensity={2.5} />
      {!low && <City width={width} height={height} cellSize={cellSize} />}
      {particles && (
        <>
          <Stars radius={70} depth={45} count={700} factor={3} saturation={0.5} fade speed={0.5} />
          <Sparkles
            count={48}
            scale={[width * cellSize * 1.45, 9, height * cellSize * 1.45]}
            position={[width * cellSize * 0.5, 3, height * cellSize * 0.5]}
            size={2}
            speed={0.3}
            opacity={0.55}
            color="#83cdff"
          />
          <Bursts
            key={room.created_at}
            impact={focus?.obstacle_hit}
            alive={focus?.alive}
            foods={room.foods ?? []}
            pulseRing={room.pulseRing}
            head={head}
            playing={room.game_state === 'PLAYING'}
            cellSize={cellSize}
          />
        </>
      )}
      <Deck streak={streak} width={width} height={height} cellSize={cellSize} />
      {!!room.obstacles?.length && (
        <ArenaBarriers obstacles={room.obstacles} alert={hazard} cellSize={cellSize} low={low} />
      )}
      {room.foods?.map((food, i) => (
        <Core key={food.id || i} food={food} cellSize={cellSize} showLight={false} />
      ))}
      {room.pulseRing && (
        <PulseRing point={room.pulseRing} cellSize={cellSize} paused={paused} />
      )}
      {players.map((s) => (
        <React.Fragment key={s.id}>
          <ThreeJSSnake
            snake={s}
            highlight={s.id === focusSnakeId && room.id !== 'single-player-room'}
            shieldBroken={(s === focus && shieldSaved) || (s.alive && !!s.obstacle_hit)}
            streak={streak}
            particles={particles}
            cellSize={cellSize}
            showLight={!low && s === focus}
            tickIntervalMs={
              room.tick_interval && s.slowed && room.id !== 'single-player-room'
                ? room.tick_interval * 2
                : room.tick_interval
            }
            paused={paused}
          />
          {!low && s.alive !== false && <SnakeTrail snake={s} cellSize={cellSize} maxTrailLength={5} />}
        </React.Fragment>
      ))}
    </Canvas>
  );
  return (
    <>
      {board}
      {target && <BearingMarker marker={marker} food={target} />}
    </>
  );
};
