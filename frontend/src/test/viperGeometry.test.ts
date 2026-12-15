import { describe, expect, it } from 'vitest';
import { makeHead, makeVertebra } from '../components/Game/viperGeometry';
import { liveries } from '../utils/livery';

describe('mechanical snake geometry', () => {
  it.each(liveries)('builds valid indexed armor and light pipes for $name', ({ paint, accent }) => {
    for (const part of [
      makeHead(paint, accent),
      makeVertebra(paint, accent, true),
      makeVertebra(paint, accent, false),
    ]) {
      for (const mesh of Object.values(part)) {
        const count = mesh.attributes.position.count;
        expect(count).toBeGreaterThan(0);
        for (const field of ['position', 'normal', 'color']) {
          expect(mesh.attributes[field].count).toBe(count);
          expect(mesh.attributes[field].array.every(Number.isFinite)).toBe(true);
        }
        expect(mesh.index!.count % 3).toBe(0);
        expect(mesh.index!.array.every((n) => n >= 0 && n < count)).toBe(true);
        mesh.computeBoundingSphere();
        expect(mesh.boundingSphere!.radius).toBeLessThan(1);
        mesh.dispose();
      }
    }
  });

  it('reduces geometry in the arena while retaining the plate silhouette', () => {
    const { paint, accent } = liveries[0];
    const hero = makeVertebra(paint, accent, true);
    const play = makeVertebra(paint, accent, false);
    expect(play.shell.index!.count).toBeLessThan(hero.shell.index!.count * 0.6);
    hero.shell.computeBoundingBox();
    play.shell.computeBoundingBox();
    expect(play.shell.boundingBox!.max.y).toBeCloseTo(hero.shell.boundingBox!.max.y, 2);
    for (const geometry of [...Object.values(hero), ...Object.values(play)]) geometry.dispose();
  });
});
