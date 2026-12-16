import { describe, expect, it } from 'vitest';
import type { Point } from '../types/game';
import { advanceRound, createRound, spawnFood } from '../utils/singlePlayer';

const difficulties = ['standard', 'hard', 'extreme'] as const;
const variants = [0, 1, 2];

// Flood from the free perimeter after temporarily blocking each open square.
// This detects sealed pockets and single-exit corridors, including long ones.
function hasAlternateRoutes(width: number, height: number, obstacles: Point[]): boolean {
  const blocked = new Uint8Array(width * height);
  for (const { x, y } of obstacles) blocked[y * width + x] = 1;
  const neighbors = Array.from(blocked.keys(), (i) =>
    [i - width, i + width, ...(i % width ? [i - 1] : []), ...(i % width < width - 1 ? [i + 1] : [])]
      .filter((j) => j >= 0 && j < blocked.length)
  );
  for (let skip = 0; skip < blocked.length; skip++) {
    if (blocked[skip]) continue;
    const seen = blocked.slice();
    const queue = [skip === 0 ? 1 : 0];
    seen[skip] = seen[queue[0]] = 1;
    for (const current of queue) {
      for (const next of neighbors[current]) {
        if (!seen[next]) {
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    if (seen.includes(0)) return false;
  }
  return true;
}

describe('solo obstacle layouts', () => {
  it.each(difficulties)('keeps all %s layouts distinct, stable and navigable', (difficulty) => {
    const layouts = variants.map((variant) => createRound(20, 20, '#abc', difficulty, variant).obstacles);
    expect(new Set(layouts.map((layout) => JSON.stringify(layout))).size).toBe(variants.length);
    for (const [variant, obstacles] of layouts.entries()) {
      expect(createRound(20, 20, '#abc', difficulty, variant + variants.length).obstacles).toEqual(obstacles);
      expect(new Set(obstacles.map(({ x, y }) => y * 20 + x)).size).toBe(obstacles.length);
      expect(obstacles.every(({ x, y }) => x > 0 && x < 19 && y > 0 && y < 19 && Math.abs(y - 10) >= 2)).toBe(true);
      expect(hasAlternateRoutes(20, 20, obstacles)).toBe(true);
    }
  });

  it('adds barriers progressively without changing the previous routes at spawn', () => {
    for (const variant of variants) {
      let previous: Point[] = [];
      for (const [tier, difficulty] of difficulties.entries()) {
        let round = createRound(20, 20, '#abc', difficulty, variant);
        const { obstacles } = round;
        expect(obstacles.length).toBeGreaterThanOrEqual([32, 50, 68][tier]);
        expect(obstacles.length).toBeLessThanOrEqual([40, 60, 82][tier]);
        expect(obstacles).toEqual(expect.arrayContaining(previous));
        previous = obstacles;
        for (let i = 0; i < 5; i++) round = advanceRound(round, 'RIGHT', 20, 20).round;
        expect(round.snake.score).toBe(1);
        expect(round.obstacles).toBe(obstacles);
        expect(obstacles).not.toContainEqual(round.food?.pos);
      }
    }
  });

  it('clips barriers without sealing paths on custom boards and leaves tiny boards empty', () => {
    for (const [width, height] of [[10, 10], [17, 13], [20, 15], [25, 22]]) {
      for (const variant of variants) {
        const { obstacles } = createRound(width, height, '#abc', 'extreme', variant);
        expect(obstacles.every(({ x, y }) => x > 0 && x < width - 1 && y > 0 && y < height - 1)).toBe(true);
        expect(hasAlternateRoutes(width, height, obstacles)).toBe(true);
      }
    }
    expect(createRound(9, 20, '#abc', 'extreme').obstacles).toEqual([]);
    expect(createRound(20, 9, '#abc', 'extreme').obstacles).toEqual([]);
  });
});

describe('barrier interactions', () => {
  it('reports the actual impact cell and stops before it with or without a shield', () => {
    const start = createRound(20, 20, '#abc');
    const moveUp = (round: typeof start) => advanceRound(round, 'UP', 20, 20);
    const nearWall = moveUp(moveUp(start).round).round;
    nearWall.snake = { ...nearWall.snake, shielded: true, shieldTimer: 10 };
    const blocked = moveUp(nearWall);
    expect(blocked).toMatchObject({
      event: 'blocked',
      impact: { x: 10, y: 7 },
      round: { snake: { alive: true, shielded: false, shieldTimer: 0, score: 0 } },
    });
    expect(blocked.round.snake.body).toEqual(nearWall.snake.body);
    expect(advanceRound(blocked.round, 'RIGHT', 20, 20).event).toBe('move');
    const lost = moveUp(blocked.round);
    expect(lost).toMatchObject({ event: 'lost', impact: { x: 10, y: 7 }, round: { snake: { alive: false } } });
    expect(lost.round.snake.body).toEqual(nearWall.snake.body);
    expect(lost.round.food).toEqual(start.food);
    expect(lost.round.obstacles).toBe(start.obstacles);
  });

  it('spawns on the only free cell and wins when every playable square is filled', () => {
    const round = createRound(5, 1, '#abc');
    round.obstacles = [{ x: 4, y: 0 }];
    round.food = spawnFood(5, 1, round.snake.body, round.obstacles);
    expect(round.food?.pos).toEqual({ x: 3, y: 0 });
    const { round: won } = advanceRound(round, 'RIGHT', 5, 1);
    expect(won.snake.alive).toBe(true);
    expect(won.food).toBeNull();
    expect(won.snake.body).toHaveLength(4);
  });
});
