import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';

// Local +Z is the nose, +Y the crown. All dimensions are in grid cells.
// Sweep rings of varying section, instead of assembling intersecting boxes.
type Section = [z: number, halfWidth: number, halfHeight: number, y?: number, x?: number];
const graphite = '#1b222b';
const steel = '#687380';
const rubber = '#090e15';

class Hull {
  positions: number[] = [];
  colors: number[] = [];
  triangles: number[] = [];

  sweep(color: string, count: number, rows: number, point: (i: number, angle: number) => Vector3) {
    const start = this.positions.length / 3;
    const c = new Color(color);
    for (let i = 0; i < rows; ++i) {
      for (let j = 0; j < count; j++) {
        const p = point(i, (j * Math.PI * 2) / count);
        this.positions.push(p.x, p.y, p.z);
        this.colors.push(c.r, c.g, c.b);
        if (i === 0) continue;
        const a = start + (i - 1) * count + j;
        const b = start + (i - 1) * count + ((j + 1) % count);
        this.triangles.push(a, b, a + count, b, b + count, a + count);
      }
    }
    // Flat end caps, with separate vertices to retain a crisp bevel.
    for (const row of [0, rows - 1]) {
      const base = this.positions.length / 3;
      const from = (start + row * count) * 3;
      this.positions.push(...this.positions.slice(from, from + count * 3));
      this.colors.push(...this.colors.slice(from, from + count * 3));
      for (let i = 1; i < count - 1; i++) {
        if (row) this.triangles.push(base, base + i, base + i + 1);
        else this.triangles.push(base, base + i + 1, base + i);
      }
    }
  }

  loft(color: string, sections: Section[], exponent = 0.58, count = 24) {
    const shape = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), exponent);
    this.sweep(color, count, sections.length, (i, angle) => {
      const [z, w, h, y = 0, x = 0] = sections[i];
      return new Vector3(x + w * shape(Math.cos(angle)), y + h * shape(Math.sin(angle)), z);
    });
  }

  build() {
    const result = new BufferGeometry();
    result.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    result.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    result.setIndex(this.triangles);
    result.computeVertexNormals();
    return result;
  }
}

export function makeHead(paint: string, _accent = '#ffffff') {
  void _accent;
  const hull = new Hull();
  const lights = new Hull();
  const jaw = new Hull();
  const trim = new Hull();

  // Recessed optical mask and narrow, chamfered nose.
  hull.loft(rubber, [
    [-0.59, 0.28, 0.21],
    [-0.35, 0.53, 0.32, 0.045],
    [0.05, 0.53, 0.29, 0.045],
    [0.38, 0.43, 0.21, 0.025],
    [0.66, 0.32, 0.155, 0.009],
    [0.7, 0.28, 0.12],
  ]);
  hull.loft(paint, [
    [-0.64, 0.13, 0.055, 0.24],
    [-0.51, 0.31, 0.105, 0.31],
    [-0.38, 0.38, 0.12, 0.325],
    [-0.24, 0.39, 0.126, 0.32],
    [0.06, 0.326, 0.13, 0.26],
    [0.35, 0.23, 0.112, 0.193],
    [0.61, 0.19, 0.096, 0.115],
    [0.718, 0.174, 0.074, 0.051],
    [0.736, 0.157, 0.053, 0.044],
  ]);
  // Center split and inset dorsal running light.
  hull.loft(graphite, [
    [-0.54, 0.07, 0.028, 0.399],
    [-0.31, 0.086, 0.03, 0.443],
    [0.07, 0.054, 0.022, 0.375],
    [0.45, 0.004, 0.009, 0.265],
  ]);
  lights.loft('#ffffff', [
    [-0.502, 0.029, 0.012, 0.435],
    [-0.3, 0.034, 0.016, 0.463],
    [0.015, 0.014, 0.01, 0.403],
    [0.2, 0.002, 0.004, 0.352],
  ]);
  hull.loft(graphite, [
    [-0.43, 0.33, 0.048, -0.146],
    [0.22, 0.431, 0.045, -0.136],
    [0.65, 0.325, 0.038, -0.117],
    [0.711, 0.266, 0.03, -0.111],
  ]);

  jaw.loft(graphite, [
    [-0.42, 0.3, 0.075, -0.2],
    [0.09, 0.452, 0.09, -0.235],
    [0.56, 0.312, 0.069, -0.254],
    [0.68, 0.25, 0.045, -0.237],
  ]);
  jaw.loft(paint, [
    [-0.37, 0.35, 0.05, -0.263],
    [-0.12, 0.445, 0.073, -0.29],
    [0.32, 0.359, 0.067, -0.318],
    [0.593, 0.3, 0.05, -0.302],
    [0.676, 0.257, 0.026, -0.269],
  ]);
  for (const s of [-1, 1]) {
    // Temple fairings sweep back past the skull. Keep a slit for the eyes.
    hull.loft(paint, [
      [-0.759, 0.012, 0.026, 0.253, s * 0.525],
      [-0.56, 0.111, 0.137, 0.226, s * 0.47],
      [-0.35, 0.153, 0.167, 0.204, s * 0.445],
      [-0.11, 0.155, 0.132, 0.228, s * 0.41],
      [0.175, 0.127, 0.092, 0.21, s * 0.368],
      [0.39, 0.084, 0.062, 0.142, s * 0.305],
      [0.533, 0.018, 0.023, 0.065, s * 0.281],
    ]);
    hull.loft(steel, [
      [-0.624, 0.06, 0.12, -0.021, s * 0.408],
      [-0.408, 0.146, 0.195, -0.014, s * 0.464],
      [-0.21, 0.137, 0.174, -0.028, s * 0.449],
      [0.097, 0.082, 0.053, -0.113, s * 0.418],
      [0.32, 0.019, 0.028, -0.118, s * 0.41],
    ]);
    hull.loft(paint, [
      [-0.63, 0.06, 0.054, -0.018, s * 0.478],
      [-0.48, 0.092, 0.132, -0.044, s * 0.53],
      [-0.313, 0.09, 0.142, -0.062, s * 0.532],
      [-0.07, 0.052, 0.064, -0.121, s * 0.49],
      [0.175, 0.02, 0.024, -0.131, s * 0.447],
    ]);
    trim.loft('#ffffff', [
      [-0.709, 0.011, 0.02, 0.12, s * 0.486],
      [-0.49, 0.05, 0.068, 0.123, s * 0.544],
      [-0.35, 0.028, 0.03, 0.131, s * 0.571],
      [-0.234, 0.004, 0.01, 0.136, s * 0.565],
    ]);
    // Light pipe tapers forward into a dark socket.
    lights.loft('#ffffff', [
      [-0.16, 0.018, 0.018, 0.083, s * 0.53],
      [-0.025, 0.055, 0.075, 0.074, s * 0.5],
      [0.104, 0.053, 0.071, 0.05, s * 0.477],
      [0.32, 0.041, 0.039, 0.004, s * 0.42],
      [0.5, 0.014, 0.01, -0.024, s * 0.377],
    ]);
    hull.loft(paint, [
      [0.297, 0.024, 0.02, -0.091, s * 0.403],
      [0.519, 0.058, 0.106, -0.01, s * 0.329],
      [0.64, 0.064, 0.119, 0.008, s * 0.272],
      [0.706, 0.063, 0.088, -0.006, s * 0.222],
      [0.729, 0.042, 0.055, -0.014, s * 0.203],
    ]);
    hull.loft(rubber, [
      [0.55, 0.022, 0.016, 0.084, s * 0.338],
      [0.662, 0.036, 0.038, 0.073, s * 0.302],
      [0.722, 0.024, 0.024, 0.039, s * 0.259],
    ]);
    for (let i = 0; i < 3; i++) {
      const z = -0.505 + i * 0.087;
      hull.loft(
        graphite,
        [
          [z, 0.014, 0.012, 0.067, s * 0.604],
          [z + 0.044, 0.017, 0.02, 0.03, s * 0.612],
          [z + 0.114, 0.009, 0.012, -0.112, s * 0.611],
        ],
        0.55,
        8
      );
    }
  }
  return { shell: hull.build(), leds: lights.build(), jaw: jaw.build(), trim: trim.build() };
}

export function makeVertebra(paint: string, _accent: string, detailed: boolean) {
  void _accent;
  const hull = new Hull();
  const lights = new Hull();
  const trim = new Hull();
  const n = detailed ? 32 : 16;
  // Flexible black bellows, exposed collar and per-segment illuminated gasket.
  hull.loft(
    rubber,
    [
      [-0.43, 0.206, 0.183],
      [-0.32, 0.298, 0.272],
      [0.28, 0.294, 0.253],
      [0.431, 0.202, 0.19],
    ],
    1,
    n
  );
  hull.loft(
    steel,
    [
      [-0.274, 0.316, 0.27],
      [-0.25, 0.344, 0.293],
      [-0.213, 0.346, 0.293],
      [-0.193, 0.328, 0.282],
    ],
    0.9,
    n
  );
  lights.loft(
    '#ffffff',
    [
      [-0.238, 0.322, 0.277],
      [-0.189, 0.36, 0.313],
      [-0.142, 0.36, 0.31],
      [-0.103, 0.328, 0.301],
    ],
    0.95,
    n
  );
  // Plates wrap only partway around each section. Varying the axial offset
  // along the arc produces the overlapping V silhouette and chamfered seams.
  function plate(start: number, end: number, color: string, radius: number, shift: number) {
    const profile = [
      [-0.19, 0.74],
      [-0.198, 0.925],
      [-0.18, 1],
      [-0.13, 1.016],
      [0.069, 0.985],
      [0.148, 0.93],
      [0.182, 0.872],
      [0.179, 0.74],
    ];
    const steps = detailed ? 10 : 4;
    hull.sweep(color, (steps + 1) * 2, profile.length, (i, a) => {
      const j = Math.round((a * (steps + 1)) / Math.PI);
      const inner = j > steps;
      const u = (inner ? j - steps - 1 : steps - j) / steps;
      const angle = start + (end - start) * u;
      const [z, r] = profile[i];
      const scale = radius * (inner ? 0.69 : r - (u === 0 || u === 1 ? 0.035 : 0));
      return new Vector3(
        Math.sin(angle) * scale,
        Math.cos(angle) * scale * 0.93,
        z + shift - Math.sin(Math.PI * u) * 0.097
      );
    });
  }
  plate(-0.68, 0.68, paint, 0.415, 0.049);
  for (const side of [-1, 1]) {
    plate(side * 1.32 - 0.58, side * 1.32 + 0.58, paint, 0.401, 0.094);
    plate(side * 2.45 - 0.5, side * 2.45 + 0.5, steel, 0.381, 0.072);
    if (detailed) {
      for (let i = 0; i < 3; i++) {
        const theta = side * (1.18 + i * 0.128);
        const y = Math.cos(theta) * 0.377;
        const x = Math.sin(theta) * 0.402;
        hull.loft(
          graphite,
          [
            [-0.12, 0.009, 0.011, y, x],
            [0.017, 0.012, 0.012, y, x],
            [0.047, 0.004, 0.01, y, x * 0.98],
          ],
          1,
          6
        );
      }
    }
  }
  hull.loft(
    graphite,
    [
      [-0.317, 0.012, 0.024, 0.375],
      [-0.212, 0.085, 0.045, 0.387],
      [0.03, 0.047, 0.028, 0.363],
      [0.1, 0.008, 0.02, 0.351],
    ],
    0.52,
    8
  );
  lights.loft(
    '#ffffff',
    [
      [-0.298, 0.007, 0.007, 0.408],
      [-0.193, 0.045, 0.017, 0.421],
      [0.028, 0.01, 0.007, 0.39],
    ],
    0.6,
    8
  );
  trim.loft(
    '#ffffff',
    [
      [-0.15, 0.104, 0.019, -0.322],
      [0.085, 0.177, 0.03, -0.33],
      [0.189, 0.09, 0.021, -0.31],
    ],
    0.65,
    8
  );
  return { shell: hull.build(), leds: lights.build(), trim: trim.build() };
}
