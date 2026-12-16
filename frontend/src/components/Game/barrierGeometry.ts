import { BufferAttribute, BufferGeometry } from 'three';

// One vertex stream lets the entire field share one opaque draw call.
export const surface = {
  base: 0,
  armor: 1,
  bevel: 2,
  lamp: 3,
  stripe: 4,
  vent: 5,
  cap: 6,
  bolt: 7,
} as const;
type Vertex = [number, number, number];

export function buildBarrierGeometry() {
  const positions: number[] = [];
  const finishes: number[] = [];
  const { base, armor, bevel, lamp, stripe, vent, cap, bolt } = surface;
  function triangle(a: Vertex, b: Vertex, c: Vertex, finish: number) {
    positions.push(...a, ...b, ...c);
    finishes.push(finish, finish, finish);
  }
  function ring(y: number, r: number, chamfer: number): Vertex[] {
    const b = r - chamfer;
    return [
      [-r, y, -b],
      [-r, y, b],
      [-b, y, r],
      [b, y, r],
      [r, y, b],
      [r, y, -b],
      [b, y, -r],
      [-b, y, -r],
    ];
  }
  function join(start: Vertex[], end: Vertex[], finish: number) {
    for (let i = 0; i < start.length; i++) {
      const j = (i + 1) % start.length;
      triangle(start[i], start[j], end[j], finish);
      triangle(start[i], end[j], end[i], finish);
    }
  }
  function lid(path: Vertex[], finish: number) {
    for (let i = 1; i + 1 < path.length; i++) triangle(path[0], path[i], path[i + 1], finish);
  }
  let edge = ring(0, 0.45, 0.1);
  function tier(y: number, r: number, c: number, finish: number) {
    const next = ring(y, r, c);
    join(edge, next, finish);
    edge = next;
  }
  tier(0.07, 0.48, 0.11, base);
  tier(0.115, 0.48, 0.11, armor);
  tier(0.15, 0.445, 0.1, bevel);
  tier(0.15, 0.405, 0.1, base);
  tier(0.195, 0.405, 0.1, lamp);
  tier(0.21, 0.425, 0.1, base);
  tier(0.405, 0.425, 0.1, vent);
  tier(0.435, 0.452, 0.113, armor);
  tier(0.47, 0.452, 0.113, lamp);
  tier(0.485, 0.483, 0.13, base);
  tier(0.545, 0.483, 0.13, armor);
  tier(0.62, 0.408, 0.11, bevel);
  tier(0.62, 0.364, 0.1, armor);
  tier(0.62, 0.344, 0.095, stripe);
  tier(0.596, 0.321, 0.09, base);
  lid(edge, cap);

  // Reinforced vertical corner rails and recessed fasteners in the lid.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const post = (y: number, depth: number): Vertex[] =>
        [
          [-0.068, -0.046],
          [-0.068, depth],
          [0.068, depth],
          [0.068, -0.046],
        ].map(([x, z]) => [sx * (0.345 + z) + sz * x, y, sz * (0.345 + z) - sx * x] as Vertex);
      join(post(0.115, 0.024), post(0.417, 0.024), armor);
      join(post(0.417, 0.024), post(0.485, 0.008), bevel);
      const screw = (h: number, r: number): Vertex[] =>
        ring(h, r, r * 0.56).map(([x, y, z]) => [sx * 0.304 + x, y, sz * 0.304 + z]);
      const top = screw(0.635, 0.023);
      join(screw(0.614, 0.032), top, base);
      lid(top, bolt);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('finish', new BufferAttribute(new Float32Array(finishes), 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
