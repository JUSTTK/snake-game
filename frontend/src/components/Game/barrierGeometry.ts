import { BufferAttribute, BufferGeometry } from 'three';

// Flat faces and a material id per triangle keep the entire field in one draw.
export const surface = {
  base: 0,
  armor: 1,
  bevel: 2,
  coupler: 3,
  conduit: 4,
  grille: 5,
  cap: 6,
  guard: 7,
  crown: 8,
} as const;

type Vertex = [number, number, number];
type Finish = (typeof surface)[keyof typeof surface];

function octagon(y: number, r: number, chamfer: number): Vertex[] {
  const b = r - chamfer;
  return [
    [-r, y, -b], [-r, y, b], [-b, y, r], [b, y, r],
    [r, y, b], [r, y, -b], [b, y, -r], [-b, y, -r],
  ];
}

export function buildBarrierGeometry() {
  const positions: number[] = [];
  const finishes: number[] = [];
  const { base, armor, bevel, coupler, conduit, grille, cap, guard, crown } = surface;
  function triangle(a: Vertex, b: Vertex, c: Vertex, finish: Finish) {
    positions.push(...a, ...b, ...c);
    finishes.push(finish, finish, finish);
  }
  function join(start: Vertex[], end: Vertex[], finish: Finish, closed = true) {
    const count = closed ? start.length : start.length - 1;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % start.length;
      triangle(start[i], start[j], end[j], finish);
      triangle(start[i], end[j], end[i], finish);
    }
  }
  function lid(path: Vertex[], finish: Finish) {
    for (let i = 1; i + 1 < path.length; i++) triangle(path[0], path[i], path[i + 1], finish);
  }

  // Armored foot, recessed power bus, overhanging upper chassis and glass well.
  let edge = octagon(0, 0.425, 0.135);
  function tier(y: number, radius: number, cut: number, finish: Finish) {
    const next = octagon(y, radius, cut);
    join(edge, next, finish);
    edge = next;
  }
  tier(0.044, 0.465, 0.14, base);
  tier(0.094, 0.465, 0.14, armor);
  tier(0.132, 0.43, 0.133, bevel);
  tier(0.132, 0.386, 0.12, base);
  tier(0.178, 0.386, 0.12, conduit);
  tier(0.194, 0.4, 0.12, base);
  tier(0.396, 0.4, 0.12, grille);
  tier(0.416, 0.417, 0.127, armor);
  tier(0.456, 0.417, 0.127, conduit);
  tier(0.482, 0.47, 0.15, base);
  tier(0.53, 0.47, 0.15, armor);
  tier(0.579, 0.421, 0.13, bevel);
  tier(0.579, 0.398, 0.125, armor);
  tier(0.568, 0.383, 0.12, conduit);
  lid(edge, cap);

  // Build one face in local coordinates, then turn it around the central well.
  // The four raised wedges expose the illuminated X between their chamfers.
  for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const point = (x: number, y: number, z: number): Vertex => [a * x + b * z, y, a * z - b * x];
    const wedge = (y: number, inset: number) => [
      point(-0.049, y, 0.133 + inset),
      point(-0.286 + inset, y, 0.37),
      point(-0.23 + inset, y, 0.433 - inset),
      point(0.23 - inset, y, 0.433 - inset),
      point(0.286 - inset, y, 0.37),
      point(0.049, y, 0.133 + inset),
    ];
    const rim = wedge(0.612, 0);
    const top = wedge(0.652, 0.032);
    join(wedge(0.558, 0), rim, armor);
    join(rim, top, bevel);
    lid(top, crown);

    // The backs of the piston covers and jaws sit inside the solid chassis.
    // Leave them open to avoid drawing 112 hidden triangles per cell.
    const post = (y: number, r: number, offset: number) =>
      octagon(y, r, r * 0.68).slice(1, 7).map(([x, h, z]) => point(x + offset, h, z + offset));
    const foot = post(0.151, 0.103, 0.317);
    const shoulder = post(0.389, 0.103, 0.317);
    join(post(0.092, 0.082, 0.306), foot, bevel, false);
    join(foot, shoulder, guard, false);
    join(shoulder, post(0.49, 0.088, 0.305), bevel, false);

    // Projecting split jaws frame a narrow, inset cyan status light.
    const jaw = (y: number, halfWidth: number, depth: number) => [
      point(-halfWidth, y, 0.365),
      point(-halfWidth, y, depth - 0.036),
      point(0.036 - halfWidth, y, depth),
      point(halfWidth - 0.036, y, depth),
      point(halfWidth, y, depth - 0.036),
      point(halfWidth, y, 0.365),
    ];
    const lower = jaw(0.194, 0.18, 0.469);
    const upper = jaw(0.385, 0.18, 0.469);
    const sill = jaw(0.228, 0.169, 0.426);
    const lintel = jaw(0.34, 0.169, 0.426);
    join(jaw(0.119, 0.137, 0.427), lower, armor, false);
    join(lower, sill, bevel, false);
    join(sill, lintel, coupler, false);
    join(lintel, upper, base, false);
    join(upper, jaw(0.463, 0.136, 0.42), bevel, false);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('finish', new BufferAttribute(new Float32Array(finishes), 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
