import type { Food, FoodType, Point } from '../types/game';
import type { Difficulty } from './obstacles';

// Everyone gets the same power-ups and base points. Routes vary each game.
const course: FoodType[] = [
  'NORMAL', 'SHIELD', 'NORMAL', 'SPECIAL',
  'NORMAL', 'SLOW', 'NORMAL', 'SPECIAL',
  'SHRINK', 'NORMAL', 'SHIELD', 'SPECIAL',
];
export const RELAY_GOAL = course.length;
export const RELAY_STAGE_SIZE = 4;

export interface Relay {
  difficulty: Difficulty;
  cores: number;
  rings: number;
  streak: number;
  bestStreak: number;
  ring?: Point;
  charged: boolean;
  steps: number;
  budget: number;
}

export function relayStage(cores: number) {
  return Math.min(3, 1 + Math.floor(cores / RELAY_STAGE_SIZE));
}

export function ringPoints(streak: number) {
  return 3 * Math.min(streak, 3);
}

// Search only when a core spawns. A segment at index i vacates its cell on
// step length - i. Paths have no repeats, so the new neck cannot block them.
function routes(width: number, height: number, body: Point[], walls: Point[]) {
  const size = width * height;
  const index = (p: Point) => p.y * width + p.x;
  const point = (i: number) => ({ x: i % width, y: Math.floor(i / width) });
  const opens = new Int32Array(size);
  body.forEach((p, i) => { opens[index(p)] = body.length - i; });
  for (const wall of walls) opens[index(wall)] = size + 1;
  const distance = new Int32Array(size).fill(-1);
  const parent = new Int32Array(size).fill(-1);
  const start = index(body[0]);
  const queue = [start];
  distance[start] = 0;
  for (const cell of queue) {
    const x = cell % width;
    const steps = distance[cell] + 1;
    for (const next of [cell - width, cell + width, x ? cell - 1 : -1, x < width - 1 ? cell + 1 : -1]) {
      if (next < 0 || next >= size || distance[next] !== -1 || opens[next] > steps) continue;
      parent[next] = cell;
      distance[next] = steps;
      queue.push(next);
    }
  }
  return {
    free: queue.filter((cell) => !opens[cell]).map(point),
    steps: (p: Point) => distance[index(p)],
    pathTo(p: Point) {
      const path: Point[] = [];
      for (let i = index(p); i !== start; i = parent[i]) path.push(point(i));
      return path; // Head first, excluding the starting head.
    },
  };
}

function findRing(
  width: number, height: number, body: Point[], walls: Point[],
  fromHead: ReturnType<typeof routes>, core: Point, budget: number
) {
  const direct = fromHead.steps(core);
  const candidates = fromHead.free.filter((p) => {
    const approach = fromHead.steps(p);
    const remaining = Math.abs(p.x - core.x) + Math.abs(p.y - core.y);
    return approach >= 3 && remaining >= 2 && approach + remaining <= budget - 2;
  });
  // Validate the second leg with the body in its new position. Leave at
  // least two spare moves. In a tight pocket it's OK to omit a bonus.
  while (candidates.length) {
    const i = Math.floor(Math.random() * candidates.length);
    const ring = candidates[i];
    candidates[i] = candidates[candidates.length - 1];
    candidates.pop();
    const path = fromHead.pathTo(ring);
    if (path.some((p) => p.x === core.x && p.y === core.y)) continue;
    const after = path.concat(body).slice(0, body.length);
    const remaining = routes(width, height, after, walls).steps(core);
    const total = path.length + remaining;
    if (remaining > 0 && total > direct && total <= budget - 2) return ring;
  }
}

export function startLeg(
  width: number, height: number, body: Point[], walls: Point[],
  difficulty: Difficulty, previous?: Relay, opening?: Food
): { relay: Relay; food: Food | null } {
  const cores = previous ? previous.cores + 1 : 0;
  const relay: Relay = {
    difficulty, cores,
    rings: previous?.rings ?? 0,
    streak: previous?.ring ? 0 : previous?.streak ?? 0,
    bestStreak: previous?.bestStreak ?? 0,
    charged: false, steps: 0, budget: 0,
  };
  if (cores === RELAY_GOAL) return { relay, food: null };
  const paths = routes(width, height, body, walls);
  const preferred = paths.free.filter((p) => paths.steps(p) >= 7 && paths.steps(p) <= 18);
  const pool = preferred.length ? preferred : paths.free;
  const target = opening?.pos ?? pool[Math.floor(Math.random() * pool.length)];
  if (!target) return { relay, food: null };
  const spare = { standard: 12, hard: 10, extreme: 8 }[difficulty] - 2 * (relayStage(cores) - 1);
  relay.steps = relay.budget = paths.steps(target) + spare;
  // A short, predictable detour on the clear starting lane teaches the ring.
  relay.ring = opening && target.x - body[0].x === 5
    ? { x: target.x - 2, y: target.y - 1 }
    : findRing(width, height, body, walls, paths, target, relay.budget);
  return { relay, food: { pos: target, type: course[cores] } };
}
