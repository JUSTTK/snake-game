import { describe, expect, it } from 'vitest';
import { buildBarrierGeometry, surface } from '../components/Game/barrierGeometry';
import type { Room, Snake } from '../types/game';
import { barrierAlert, sameBarriers } from '../utils/barriers';

describe('arena obstacles', () => {
  const snake: Snake = { body: [{ x: 3, y: 5 }], direction: 'UP', color: '#fff', alive: true };
  const room: Room = {
    id: 'test',
    name: 'arena',
    created_at: '',
    updated_at: '',
    foods: [],
    players: [snake],
    game_state: 'PLAYING',
    map_size: { x: 20, y: 20 },
    obstacles: [
      { x: 3, y: 2 },
      { x: 3, y: 6 },
      { x: 2, y: 4 },
      { x: 3, y: 3 },
      { x: 7, y: 5 },
    ],
  };
  it('warns only for the nearest approaching cell up to three steps ahead', () => {
    expect(barrierAlert(room, snake)).toEqual({ cell: { x: 3, y: 3 }, steps: 2 });
    expect(barrierAlert(room, { ...snake, direction: 'RIGHT' })).toBeUndefined();
    expect(barrierAlert(room, { ...snake, direction: 'LEFT' })).toBeUndefined();
    expect(barrierAlert(room, { ...snake, direction: 'DOWN' })?.steps).toBe(1);
    expect(barrierAlert({ ...room, game_state: 'PAUSED' }, snake)).toBeUndefined();
    expect(barrierAlert(room, { ...snake, alive: false })).toBeUndefined();
    const hit = { x: 3, y: 6 };
    expect(
      barrierAlert({ ...room, game_state: 'FINISHED' }, { ...snake, alive: false, obstacle_hit: hit })
    ).toEqual({ cell: hit, steps: 0 });
  });
  it('accepts snapshots from servers without obstacles and notices a same-size layout change', () => {
    expect(barrierAlert({ ...room, obstacles: undefined }, snake)).toBeUndefined();
    expect(
      sameBarriers(
        room.obstacles,
        room.obstacles?.map((p) => ({ ...p }))
      )
    ).toBe(true);
    expect(sameBarriers([{ x: 1, y: 1 }], [{ x: 1, y: 0 }])).toBe(false);
    expect(sameBarriers(room.obstacles, undefined)).toBe(false);
  });
  it('fits each hull into its grid cell with the hazard panel facing up', () => {
    const geometry = buildBarrierGeometry();
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect(Math.max(max.x, max.z, -min.x, -min.z)).toBeLessThan(0.5);
    expect(min.y).toBe(0);
    expect(max.y).toBeLessThan(0.75);
    const { normal, finish, position } = geometry.attributes;
    expect(finish.count).toBe(position.count);
    expect(new Set(finish.array)).toEqual(new Set(Object.values(surface)));
    for (let i = 0; i < normal.count; i += 3) {
      expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1);
      if (finish.getX(i) === surface.cap) expect(normal.getY(i)).toBe(1);
    }
    geometry.dispose();
  });
});
