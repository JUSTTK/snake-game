import { describe, expect, it } from 'vitest';
import type { Direction } from '../types/game';
import { advanceRound, createRound, directionForKey, queueTurn, spawnFood } from '../utils/singlePlayer';

describe('single-player rounds', () => {
  it('starts with a six-piece body and a reachable food on the center row', () => {
    let round = createRound(20, 20, '#ff6025');
    expect(round.snake.body).toHaveLength(6);
    expect(round.snake.body[0]).toEqual({ x: 10, y: 10 });
    expect(round.snake.body[5]).toEqual({ x: 5, y: 10 });
    expect(round.food?.pos).toEqual({ x: 15, y: 10 });
    for (let i = 0; i < 5; i++) round = advanceRound(round, 'RIGHT', 20, 20).round;
    expect(round.snake.score).toBe(1);
    expect(round.snake.body).toHaveLength(7);
    const { x, y } = round.food!.pos;
    expect(round.snake.body.some((p) => p.x === x && p.y === y)).toBe(false);
  });

  it('ends a full board without placing food inside the body', () => {
    const start = createRound(3, 1, '#abc');
    const { round, event } = advanceRound(start, 'RIGHT', 3, 1);
    expect(event).toBe('NORMAL');
    expect(round.snake.alive).toBe(true);
    expect(round.snake.score).toBe(1);
    expect(round.food).toBeNull();
    expect(start.snake.body).toHaveLength(2);
    const vertical = createRound(1, 2, '#abc');
    expect(advanceRound(vertical, vertical.snake.direction, 1, 2).round.food).toBeNull();
  });

  it('prefers distant food but still finds the last free adjacent cell', () => {
    const body = [{ x: 0, y: 0 }];
    expect(spawnFood(4, 1, body)?.pos).toEqual({ x: 3, y: 0 });
    body.push({ x: 2, y: 0 }, { x: 3, y: 0 });
    expect(spawnFood(4, 1, body)?.pos).toEqual({ x: 1, y: 0 });
  });

  it('checks collisions against the moving body and spends a shield only once', () => {
    const start = createRound(20, 20, '#abc');
    start.snake.body = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    expect(advanceRound(start, 'DOWN', 20, 20).event).toBe('move');
    start.snake.body.push({ x: 0, y: 2 });
    expect(advanceRound(start, 'DOWN', 20, 20).event).toBe('lost');
    start.snake.shielded = true;
    const blocked = advanceRound(start, 'UP', 20, 20);
    expect(blocked.event).toBe('blocked');
    expect(blocked.round.snake.body).toEqual(start.snake.body);
    expect(advanceRound(blocked.round, 'UP', 20, 20).event).toBe('lost');
  });

  it('applies the full buff duration and shrink score without mutating the old body', () => {
    const start = createRound(20, 20, '#abc');
    const pos = { x: 11, y: 10 };
    start.food = { pos, type: 'SLOW' };
    const slow = advanceRound(start, 'RIGHT', 20, 20).round;
    expect(slow.snake.slowTimer).toBe(25);
    slow.food = { pos: { x: 12, y: 10 }, type: 'SHIELD' };
    const shield = advanceRound(slow, 'RIGHT', 20, 20).round;
    expect(shield.snake).toMatchObject({ slowTimer: 24, shieldTimer: 30, score: 5 });
    start.food = { pos, type: 'SHRINK' };
    const shrunk = advanceRound(start, 'RIGHT', 20, 20).round;
    expect(shrunk.snake.body).toHaveLength(5);
    expect(shrunk.snake.score).toBe(2);
    expect(start.snake.body).toHaveLength(6);
  });

  it('caps late-game shrinkage at three segments after growth', () => {
    const round = createRound(64, 8, '#abc');
    round.snake.body = Array.from({ length: 30 }, (_, i) => ({ x: 32 - i, y: 4 }));
    round.food = { pos: { x: 33, y: 4 }, type: 'SHRINK' };
    const next = advanceRound(round, 'RIGHT', 64, 8).round;
    expect(next.snake.body).toHaveLength(28);
    expect(next.snake.score).toBe(2);
  });
});

describe('single-player input', () => {
  it('buffers two consecutive turns but rejects duplicates and reversals', () => {
    const turns: Direction[] = [];
    expect(queueTurn(turns, 'RIGHT', 'LEFT')).toBe(false);
    expect(queueTurn(turns, 'RIGHT', 'UP')).toBe(true);
    expect(queueTurn(turns, 'RIGHT', 'UP')).toBe(false);
    expect(queueTurn(turns, 'RIGHT', 'DOWN')).toBe(false);
    expect(queueTurn(turns, 'RIGHT', 'LEFT')).toBe(true);
    expect(queueTurn(turns, 'RIGHT', 'DOWN')).toBe(false);
    expect(turns).toEqual(['UP', 'LEFT']);
  });

  it('accepts either preset by default and respects custom bindings', () => {
    expect(directionForKey('W')).toBe('UP');
    expect(directionForKey('ArrowLeft')).toBe('LEFT');
    const custom = { up: 'i', down: 'k', left: 'j', right: 'l', pause: 'p' };
    expect(directionForKey('I', custom)).toBe('UP');
    expect(directionForKey('w', custom)).toBeNull();
  });
});
