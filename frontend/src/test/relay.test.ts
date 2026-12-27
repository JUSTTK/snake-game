import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Direction, Point } from '../types/game';
import { advanceRound, createRound, stepDuration, type Round } from '../utils/singlePlayer';

const start = () => createRound(20, 20, '#abc', 'standard', 0, 'relay');
const walk = (round: Round, path: Direction[]) =>
  path.reduce((state, dir) => advanceRound(state, dir, 20, 20).round, round);

// Independent player: carry a moving body for each path and replay the resulting
// inputs through the real engine. Never walk through a core on the way to a ring.
function route({ snake, obstacles, food }: Round, target: Point) {
  const index = (p: Point) => p.y * 20 + p.x;
  const seen = new Set(obstacles.map(index));
  if (target !== food!.pos) seen.add(index(food!.pos));
  const queue = [{ body: snake.body.map(index), path: [] as Direction[] }];
  seen.add(queue[0].body[0]);
  for (const { body, path } of queue) {
    const head = body[0];
    if (head === index(target)) return path;
    const moves = { UP: head - 20, DOWN: head + 20, LEFT: head - 1, RIGHT: head + 1 };
    for (const dir of Object.keys(moves) as Direction[]) {
      const next = moves[dir];
      if (next < 0 || next >= 400 || Math.abs(next % 20 - head % 20) > 1 || seen.has(next)) continue;
      const rest = body.slice(0, -1);
      if (rest.includes(next)) continue;
      seen.add(next);
      queue.push({ body: [next, ...rest], path: [...path, dir] });
    }
  }
  throw new Error(`No route to ${target.x}, ${target.y}`);
}

describe('pulse relay', () => {
  beforeEach(() => {
    let seed = 42;
    vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it.each(['standard', 'hard', 'extreme'] as const)('finishes all %s layouts via ring detours', (tier) => {
    for (const variant of [0, 1, 2]) {
      let round = createRound(20, 20, '#abc', tier, variant, 'relay');
      let rings = 0;
      for (let i = 0; i < 12; i++) {
        const { ring, steps } = round.relay!;
        const core = round.food!.pos;
        const direct = route(round, core);
        const stage = Math.floor(i / 4);
        expect(stepDuration(round)).toBe(170 - 20 * stage + (round.snake.slowed ? 100 : 0));
        expect(steps).toBe(direct.length + { standard: 12, hard: 10, extreme: 8 }[tier] - 2 * stage);
        if (ring) {
          expect([...round.obstacles, ...round.snake.body, core]).not.toContainEqual(ring);
          const approach = route(round, ring);
          const before = round.snake.score;
          round = walk(round, approach);
          rings++;
          expect(round.relay).toMatchObject({ charged: true, rings, streak: rings, steps: steps - approach.length });
          expect(round.relay!.ring).toBeUndefined();
          expect(round.snake.score - before).toBe(Math.min(9, 3 * rings));
          const finish = route(round, core);
          expect(approach.length + finish.length).toBeGreaterThan(direct.length);
          expect(approach.length + finish.length).toBeLessThanOrEqual(steps - 2);
          round = walk(round, finish);
        } else {
          round = walk(round, direct);
        }
        expect(round.relay).toMatchObject({ cores: i + 1, charged: false, bestStreak: rings });
        expect(round.snake.alive).toBe(true);
      }
      expect(rings).toBeGreaterThanOrEqual(4);
      expect(round.food).toBeNull();
      expect(round.snake.score).toBe(30 + 3 + 6 + (rings - 2) * 9);
    }
  });

  it('breaks a streak on a skipped ring and starts a fresh run without old rewards', () => {
    const initial = start();
    const charged = walk(initial, route(initial, initial.relay!.ring!));
    const second = walk(charged, route(charged, charged.food!.pos));
    expect(second.relay!.ring).toBeDefined();
    const third = walk(second, route(second, second.food!.pos));
    expect(third.relay).toMatchObject({ cores: 2, rings: 1, streak: 0, bestStreak: 1 });
    expect(third.snake).toMatchObject({ score: 7, shielded: true });
    expect(start()).toEqual(initial);
  });

  it('accepts a last-step core, but a ring and shield cannot prevent a timeout', () => {
    const round = start();
    round.relay!.steps = 5;
    expect(walk(round, route(round, round.food!.pos)).relay!.cores).toBe(1);
    round.snake.shielded = true;
    round.snake.shieldTimer = 10;
    round.relay!.steps = 4;
    expect(walk(round, route(round, round.relay!.ring!))).toMatchObject({
      loss: 'timeout', snake: { alive: false, score: 0 }, relay: { steps: 0, rings: 0 },
    });
  });

  it('grants a single shield recovery window without spending a step', () => {
    const nearWall = walk(start(), ['UP', 'UP']);
    nearWall.snake.shielded = true;
    nearWall.snake.shieldTimer = 1;
    const saved = walk(nearWall, ['UP']);
    expect(saved.snake.body).toEqual(nearWall.snake.body);
    expect(saved.relay).toEqual(nearWall.relay);
    expect(stepDuration(saved)).toBe(500);
    expect(stepDuration(walk(saved, ['RIGHT']))).toBe(170);
    expect(walk(saved, ['UP'])).toMatchObject({ loss: 'obstacle', snake: { alive: false } });
  });

  it('distinguishes a dead end after a pickup from completing the course', () => {
    const round = start();
    round.obstacles.push({ x: 15, y: 9 }, { x: 15, y: 11 }, { x: 16, y: 10 });
    expect(walk(round, route(round, round.food!.pos))).toMatchObject({
      loss: 'trapped', food: null, snake: { alive: false, score: 1 }, relay: { cores: 1 },
    });
    expect(walk(start(), ['UP', 'LEFT', 'DOWN']).loss).toBe('body');
    expect(walk(start(), Array(10).fill('RIGHT')).loss).toBe('boundary');
  });
});
