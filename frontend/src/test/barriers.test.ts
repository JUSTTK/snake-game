import { describe, expect, it } from 'vitest';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { buildBarrierGeometry, surface } from '../components/Game/barrierGeometry';
import type { Room, Snake } from '../types/game';
import { barrierAlert, collisionAlert, sameBarriers } from '../utils/barriers';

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
  describe('solo collision warnings', () => {
    const solo = { ...room, id: 'single-player-room', obstacles: [] };
    // Heading up. The body crosses our path two cells ahead, at index 6.
    const loop: Snake = {
      ...snake,
      body: [
        { x: 3, y: 5 }, { x: 3, y: 6 }, { x: 4, y: 6 },
        { x: 4, y: 5 }, { x: 4, y: 4 }, { x: 4, y: 3 },
        { x: 3, y: 3 }, { x: 2, y: 3 }, { x: 1, y: 3 },
      ],
    };
    it('counts down to the first out-of-bounds step only during active solo play', () => {
      const near = { ...snake, body: [{ x: 5, y: 2 }] };
      expect(collisionAlert(solo, near)).toEqual({ kind: 'edge', steps: 3, cell: { x: 5, y: -1 } });
      expect(collisionAlert(solo, { ...near, direction: 'DOWN' })).toBeUndefined();
      expect(collisionAlert(solo, { ...near, alive: false })).toBeUndefined();
      expect(collisionAlert({ ...solo, game_state: 'PAUSED' }, near)).toBeUndefined();
      expect(collisionAlert(room, near)).toBeUndefined();
      expect(collisionAlert(solo, { ...near, body: [{ x: 5, y: 3 }] })).toBeUndefined();
      expect(collisionAlert(solo, { ...near, body: [{ x: 5, y: 0 }] })?.steps).toBe(1);
    });
    it('accounts for a vacating tail, growth and shrinkage before crossing the body', () => {
      const shorter = { ...loop, body: loop.body.slice(0, -1) };
      const pos = { x: 3, y: 4 };
      const warning = { kind: 'self', steps: 2, cell: { x: 3, y: 3 } };
      expect(collisionAlert(solo, shorter)).toBeUndefined();
      expect(collisionAlert({ ...solo, foods: [{ type: 'NORMAL', pos }] }, shorter)).toEqual(warning);
      expect(collisionAlert(solo, loop)).toEqual(warning);
      expect(collisionAlert({ ...solo, foods: [{ type: 'SHRINK', pos }] }, loop)).toBeUndefined();
      expect(collisionAlert({ ...solo, id: 'online' }, loop)).toBeUndefined();
    });
    it('prioritizes the nearest hazard without changing the barrier lights', () => {
      const far = { ...solo, obstacles: [{ x: 3, y: 2 }] };
      const near = { ...solo, obstacles: [{ x: 3, y: 4 }] };
      expect(collisionAlert(far, loop)?.kind).toBe('self');
      expect(barrierAlert(far, loop)?.steps).toBe(3);
      expect(collisionAlert(near, loop)).toMatchObject({ kind: 'barrier', steps: 1 });
      expect(collisionAlert(far, { ...loop, obstacle_hit: { x: 2, y: 5 } })).toMatchObject({
        kind: 'barrier', steps: 0,
      });
    });
    it('stops looking ahead if the next pickup fills the board', () => {
      const lastBite: Room = {
        ...solo,
        map_size: { x: 1, y: 2 },
        foods: [{ pos: { x: 0, y: 0 }, type: 'NORMAL' }],
      };
      expect(collisionAlert(lastBite, { ...snake, body: [{ x: 0, y: 1 }] })).toBeUndefined();
    });
  });
  it('leaves the X trench visible between all four raised armor plates', () => {
    const mesh = new Mesh(buildBarrierGeometry(), new MeshBasicMaterial());
    const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
    const sample = (x: number, z: number) => {
      ray.ray.origin.set(x, 1, z);
      const hit = ray.intersectObject(mesh)[0];
      const finish = mesh.geometry.getAttribute('finish').getX(hit.face!.a);
      return { finish, height: hit.point.y };
    };
    const center = sample(0, 0);
    expect(center.finish).toBe(surface.cap);
    for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const plate = sample(x * 0.28, z * 0.28);
      expect(plate.finish).toBe(surface.crown);
      expect(plate.height).toBeGreaterThan(center.height);
      for (const d of [0.1, 0.23]) {
        expect(sample((x - z) * d, (x + z) * d).finish).toBe(surface.cap);
      }
    }
    mesh.geometry.dispose();
    mesh.material.dispose();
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
