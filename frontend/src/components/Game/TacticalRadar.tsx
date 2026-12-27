import React from 'react';
import { FOOD_MARKER_COLOR, type Room } from '../../types/game';
import { barrierAlert } from '../../utils/barriers';

interface TacticalRadarProps {
  room: Room;
  focusSnakeId?: string;
}

/**
 * Zero-WebGL, ultra-crisp 2D SVG Cyber Tactical Radar for instant food & snake tracking.
 */
export const TacticalRadar: React.FC<TacticalRadarProps> = React.memo(({ room, focusSnakeId }) => {
  const cols = room.map_size.x || 20;
  const rows = room.map_size.y || 20;
  const cell = 10;
  const vbW = cols * cell;
  const vbH = rows * cell;

  const primaryFood = room.foods?.[0];
  const ring = room.pulseRing;
  const hazard = barrierAlert(
    room,
    room.players.find((s) => s.id === focusSnakeId)
  );
  // Two static paths for the entire layout, even on the densest board.
  const walls = React.useMemo(() => {
    if (!room.obstacles?.length) return;
    let plates = '';
    let crosses = '';
    for (const { x, y } of room.obstacles) {
      const left = x * cell;
      const top = y * cell;
      plates += `M${left + 2} ${top + 0.5}h6l1.5 1.5v6l-1.5 1.5h-6l-1.5-1.5v-6z`;
      crosses += `M${left + 2.4} ${top + 2.4}l5.2 5.2m0-5.2l-5.2 5.2`;
    }
    return { plates, crosses };
  }, [room.obstacles]);

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center bg-[#030916] p-3">
      <div className="relative aspect-square w-full max-w-[210px] overflow-hidden rounded-xl border border-cyan-500/30 bg-[#040d1f] shadow-[inset_0_0_24px_rgba(0,217,245,0.12)]">
        <svg viewBox={`0 0 ${vbW} ${vbH}`} className="h-full w-full">
          <defs>
            <pattern id="radar-grid" width={cell * 2} height={cell * 2} patternUnits="userSpaceOnUse">
              <path
                d={`M ${cell * 2} 0 L 0 0 0 ${cell * 2}`}
                fill="none"
                stroke="rgba(0, 217, 245, 0.14)"
                strokeWidth="0.6"
              />
            </pattern>
            <radialGradient id="radar-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(0, 217, 245, 0.12)" />
              <stop offset="100%" stopColor="rgba(2, 6, 17, 0)" />
            </radialGradient>
          </defs>

          {/* Grid & center reticle */}
          <rect width={vbW} height={vbH} fill="url(#radar-grid)" />
          <rect width={vbW} height={vbH} fill="url(#radar-glow)" />
          <circle
            cx={vbW / 2}
            cy={vbH / 2}
            r={Math.min(vbW, vbH) * 0.25}
            fill="none"
            stroke="rgba(0, 217, 245, 0.22)"
            strokeWidth="0.7"
            strokeDasharray="3 3"
          />
          <line
            x1={vbW / 2}
            y1={0}
            x2={vbW / 2}
            y2={vbH}
            stroke="rgba(0, 217, 245, 0.12)"
            strokeWidth="0.6"
          />
          <line
            x1={0}
            y1={vbH / 2}
            x2={vbW}
            y2={vbH / 2}
            stroke="rgba(0, 217, 245, 0.12)"
            strokeWidth="0.6"
          />

          {walls && (
            <>
              <path data-layer="obstacles" d={walls.plates} fill="#471853" />
              <path d={walls.crosses} fill="none" stroke="#ff65ea" strokeWidth={2.1} strokeLinecap="round" />
            </>
          )}
          {hazard && (
            <rect
              data-layer="obstacle-alert"
              x={hazard.cell.x * cell}
              y={hazard.cell.y * cell}
              width={cell}
              height={cell}
              fill="#ff333e"
              stroke="#fff"
              strokeWidth={1.5}
            />
          )}
          {/* Food Energy Core Blips */}
          {room.foods?.map((food, idx) => {
            const fx = food.pos.x * cell + cell / 2;
            const fy = food.pos.y * cell + cell / 2;
            const color = FOOD_MARKER_COLOR[food.type] ?? FOOD_MARKER_COLOR.NORMAL;
            return (
              <g key={`radar-food-${idx}`}>
                <circle cx={fx} cy={fy} r={cell * 0.85} fill={color} opacity="0.24" />
                <circle cx={fx} cy={fy} r={cell * 0.42} fill={color} />
              </g>
            );
          })}

          {ring && (
            <g
              data-layer="pulse-ring"
              transform={`translate(${(ring.x + 0.5) * cell} ${(ring.y + 0.5) * cell})`}
              fill="none"
              stroke="#49ffd1"
            >
              <title>脉冲环 [{ring.x}, {ring.y}]</title>
              <circle r={cell * 0.39} strokeWidth={4} opacity={0.25} />
              <circle r={cell * 0.36} strokeWidth={2.2} />
            </g>
          )}

          {/* Snakes */}
          {room.players?.map((snake) => {
            if (!snake.body || snake.body.length === 0) return null;
            const isFocus = snake.id === focusSnakeId;
            const color = snake.shielded
              ? '#fbbf24'
              : snake.slowed
                ? '#38bdf8'
                : snake.color || '#00f5a0';

            const points = snake.body
              .map((seg) => `${seg.x * cell + cell / 2},${seg.y * cell + cell / 2}`)
              .join(' ');
            const head = snake.body[0];
            const hx = head.x * cell + cell / 2;
            const hy = head.y * cell + cell / 2;

            return (
              <g key={`radar-snake-${snake.id}`} opacity={snake.alive === false ? 0.35 : 1}>
                {snake.body.length > 1 && (
                  <polyline
                    points={points}
                    fill="none"
                    stroke={color}
                    strokeWidth={cell * 0.56}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.85"
                  />
                )}
                <circle
                  cx={hx}
                  cy={hy}
                  r={cell * (isFocus ? 0.52 : 0.44)}
                  fill="#ffffff"
                  stroke={color}
                  strokeWidth="1.8"
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Bottom radar telemetry strip */}
      <div className="font-mono-tech mt-2 flex w-full max-w-[210px] items-center justify-between text-[10px] text-cyan-300/80">
        <span>
          GRID {cols}×{rows}
        </span>
        <span>{primaryFood ? `CORE [${primaryFood.pos.x}, ${primaryFood.pos.y}]` : 'SCANNING...'}</span>
      </div>
    </div>
  );
});
