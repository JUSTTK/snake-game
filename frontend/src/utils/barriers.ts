import type { Direction, Point, Room, Snake } from '../types/game';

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
    if (steps > 0 && steps <= 3 && (!closest || steps < closest.steps)) closest = { cell, steps };
  }
  return closest;
}

// The server sends a complete snapshot every tick. Keep the same obstacle
// array until a room changes layout, to avoid uploading instance data again.
export function sameBarriers(a?: Point[], b?: Point[]) {
  return (
    a === b || !!(a && b && a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y))
  );
}
