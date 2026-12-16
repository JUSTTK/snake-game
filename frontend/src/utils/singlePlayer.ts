import { FOOD_CONFIG, type Direction, type Food, type FoodType, type Point, type Snake } from '../types/game';
import { isReverseDirection, keyToDirection } from './direction';
import { buildObstacles, type Difficulty } from './obstacles';
import type { KeyBinding } from '../store/settingsStore';

export type { Difficulty } from './obstacles';

export interface Round {
  snake: Snake & { score: number };
  food: Food | null;
  obstacles: Point[];
}

interface Step {
  round: Round;
  event: 'move' | 'blocked' | 'lost' | FoodType;
  impact?: Point;
}

const DELTAS: Record<Direction, Point> = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
};

const FOOD_WEIGHTS: { type: FoodType; weight: number; minLen: number }[] = [
  { type: 'NORMAL', weight: 55, minLen: 0 },
  { type: 'SPECIAL', weight: 10, minLen: 0 },
  { type: 'SLOW', weight: 12, minLen: 4 },
  { type: 'SHIELD', weight: 10, minLen: 5 },
  { type: 'SHRINK', weight: 13, minLen: 6 },
];

function pickFoodType(length: number): FoodType {
  const eligible = FOOD_WEIGHTS.filter((entry) => length >= entry.minLen);
  let roll = Math.random() * eligible.reduce((sum, entry) => sum + entry.weight, 0);
  for (const entry of eligible) {
    roll -= entry.weight;
    if (roll < 0) return entry.type;
  }
  return 'NORMAL';
}

// Prefer a clear run to the next food. Even with a single cell free there is
// no retry limit that can put food inside the snake.
export function spawnFood(width: number, height: number, body: Point[], obstacles: Point[] = []): Food | null {
  const occupied = new Uint8Array(width * height);
  for (const point of body) occupied[point.y * width + point.x] = 1;
  for (const point of obstacles) occupied[point.y * width + point.x] = 1;
  const near: number[] = [];
  const far: number[] = [];
  for (let i = 0; i < occupied.length; i++) {
    if (occupied[i]) continue;
    const dx = i % width - body[0].x;
    const dy = Math.floor(i / width) - body[0].y;
    (dx * dx + dy * dy < 9 ? near : far).push(i);
  }
  const pool = far.length ? far : near;
  if (!pool.length) return null;
  const cell = pool[Math.floor(Math.random() * pool.length)];
  return {
    pos: { x: cell % width, y: Math.floor(cell / width) },
    type: pickFoodType(body.length),
  };
}

export function createRound(
  width: number, height: number, color: string, difficulty: Difficulty = 'standard', variant = 0
): Round {
  const vertical = width === 1;
  const span = vertical ? height : width;
  const head = Math.max(0, Math.min(span - 2, Math.floor(span / 2)));
  const point = (i: number) => vertical ? { x: 0, y: i } : { x: i, y: Math.floor(height / 2) };
  return {
    obstacles: buildObstacles(width, height, difficulty, variant),
    snake: {
      id: 'single-player',
      name: '玩家',
      body: Array.from({ length: Math.min(6, head + 1) }, (_, i) => point(head - i)),
      direction: vertical ? 'DOWN' : 'RIGHT',
      color,
      score: 0,
      alive: true,
      shielded: false,
      shieldTimer: 0,
      slowed: false,
      slowTimer: 0,
    },
    food: span > 1 ? { pos: point(Math.min(head + 5, span - 1)), type: 'NORMAL' } : null,
  };
}

export function directionForKey(key: string, custom?: KeyBinding): Direction | null {
  if (!custom) return keyToDirection(key);
  const normalized = key.toLowerCase();
  if (normalized === custom.up.toLowerCase()) return 'UP';
  if (normalized === custom.down.toLowerCase()) return 'DOWN';
  if (normalized === custom.left.toLowerCase()) return 'LEFT';
  if (normalized === custom.right.toLowerCase()) return 'RIGHT';
  return null;
}

// Two quick perpendicular turns should execute on consecutive ticks. Always
// check reversals relative to the last accepted input, not just the head.
export function queueTurn(turns: Direction[], heading: Direction, next: Direction): boolean {
  const previous = turns[turns.length - 1] ?? heading;
  if (turns.length >= 2 || previous === next || isReverseDirection(previous, next)) return false;
  turns.push(next);
  return true;
}

export function advanceRound(
  { snake, food, obstacles = [] }: Omit<Round, 'obstacles'> & { obstacles?: Point[] },
  direction: Direction, width: number, height: number
): Step {
  const delta = DELTAS[direction];
  const x = snake.body[0].x + delta.x;
  const y = snake.body[0].y + delta.y;
  const eaten = food?.pos.x === x && food.pos.y === y ? food.type : null;
  const solidLength = snake.body.length - (eaten ? 0 : 1);
  const impact = obstacles.find((p) => p.x === x && p.y === y);
  const collision = impact || x < 0 || x >= width || y < 0 || y >= height ||
    snake.body.some((p, index) => index < solidLength && p.x === x && p.y === y);

  if (collision) {
    if (snake.shielded) {
      return {
        round: { snake: { ...snake, shielded: false, shieldTimer: 0 }, food, obstacles },
        event: 'blocked',
        impact,
      };
    }
    return { round: { snake: { ...snake, alive: false }, food, obstacles }, event: 'lost', impact };
  }

  const body = [{ x, y }, ...snake.body];
  if (!eaten) body.pop();
  if (eaten === 'SHRINK' && body.length > 3) {
    body.length = Math.max(3, body.length - Math.floor(body.length / 3));
  }
  const shieldTimer = eaten === 'SHIELD' ? 30 : Math.max(0, (snake.shieldTimer ?? 0) - 1);
  const slowTimer = eaten === 'SLOW' ? 25 : Math.max(0, (snake.slowTimer ?? 0) - 1);
  const next = {
    ...snake,
    body,
    direction,
    score: snake.score + (eaten ? FOOD_CONFIG[eaten].score : 0),
    shieldTimer,
    shielded: shieldTimer > 0,
    slowTimer,
    slowed: slowTimer > 0,
  };
  return {
    round: { snake: next, food: eaten ? spawnFood(width, height, body, obstacles) : food, obstacles },
    event: eaten ?? 'move',
  };
}
