import type { Direction, Point, Room, Snake } from '../types/game';
import { shrinkLength } from './singlePlayer';

const LOOKAHEAD = 3;

const vectors: Record<Direction, [number, number]> = {
  RIGHT: [1, 0],
  LEFT: [-1, 0],
  DOWN: [0, 1],
  UP: [0, -1],
};

export interface BarrierAlert {
  cell: Point;
  steps: number;
}

export function barrierAlert(room: Room, snake?: Snake): BarrierAlert | undefined {
  if (snake?.obstacle_hit) return { cell: snake.obstacle_hit, steps: 0 };
  const head = snake?.body[0];
  if (!head || snake?.alive === false || room.game_state !== 'PLAYING' || !room.obstacles?.length)
    return;
  const [dx, dy] = vectors[snake.direction];
  let closest: BarrierAlert | undefined;
  for (const cell of room.obstacles) {
    const x = cell.x - head.x;
    const y = cell.y - head.y;
    if (x * dy !== y * dx) continue;
    const steps = x * dx + y * dy;
    if (steps > 0 && steps <= LOOKAHEAD && (!closest || steps < closest.steps)) {
      closest = { cell, steps };
    }
  }
  return closest;
}

interface CollisionAlert extends BarrierAlert {
  kind: 'barrier' | 'edge' | 'self';
}

// Only the HUD predicts solo collisions. The radar and 3D barrier lights still
// use barrierAlert so they never paint the tail or an out-of-bounds cell.
export function collisionAlert(room: Room, snake?: Snake): CollisionAlert | undefined {
  const wall = barrierAlert(room, snake);
  const barrier = wall && { ...wall, kind: 'barrier' as const };
  if (
    room.id !== 'single-player-room' ||
    room.game_state !== 'PLAYING' ||
    !snake?.body.length ||
    snake.alive === false ||
    snake.obstacle_hit
  ) {
    return barrier;
  }

  const head = snake.body[0];
  const [dx, dy] = vectors[snake.direction];
  const { x: width, y: height } = room.map_size;
  const food = room.foods[0];
  let length = snake.body.length;
  for (let steps = 1; steps <= LOOKAHEAD; steps++) {
    if (steps === barrier?.steps) return barrier;
    const x = head.x + dx * steps;
    const y = head.y + dy * steps;
    if (x < 0 || y < 0 || x >= width || y >= height) {
      return { kind: 'edge', cell: { x, y }, steps };
    }

    // Moving straight can't hit a newly added segment. Only test the prefix
    // of the original body that remains after the tail vacates this step.
    const eating = food?.pos.x === x && food.pos.y === y;
    const retained = length - steps + Number(eating);
    if (snake.body.some((p, i) => i < retained && p.x === x && p.y === y)) {
      return { kind: 'self', cell: { x, y }, steps };
    }
    if (eating) {
      length = food.type === 'SHRINK' ? shrinkLength(length + 1) : length + 1;
      if (length + (room.obstacles?.length ?? 0) === width * height) return;
    }
  }
}

// The server sends a complete snapshot every tick. Keep the same obstacle
// array until a room changes layout, to avoid uploading instance data again.
export function sameBarriers(a?: Point[], b?: Point[]) {
  return (
    a === b || !!(a && b && a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y))
  );
}
