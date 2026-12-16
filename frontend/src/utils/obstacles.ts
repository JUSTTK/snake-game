import type { Point } from '../types/game';

export type Difficulty = 'standard' | 'hard' | 'extreme';

// Each diagram describes the upper half of an arena, from the outside in.
// Higher difficulties add the next layer without moving the familiar walls.
// Each 20 × 20 layout admits a cycle through every free cell, including the
// six starting segments and the straight run to the first food.
const layers: Record<Difficulty, string> = { standard: '1', hard: '12', extreme: '123' };
const layouts = [
  // Paired elbows guarding the central lane.
  [
    '......1111.....3',
    '.111.........1.3',
    '...1......2..1..',
    '22......332.31..',
    '......1.......32',
    '.11.3.111..12..2',
    '.22.3.......3..2',
  ],
  // Parallel gates leading into the outer ring.
  [
    '....1......33...',
    '....1..1111...12',
    '1111..........13',
    '.......33...2...',
    '.....1..3.1.2.22',
    '23...1..3.1.2.22',
    '23...1....1.....',
  ],
  // Staggered rails and offset slalom passages.
  [
    '..22..33..333...',
    '1....1......3.13',
    '11...1...11...13',
    '.....1.22.......',
    '.....1.....2..2.',
    '.111...11..2.11.',
    '.1..33....22....',
  ],
];

export function buildObstacles(width: number, height: number, difficulty: Difficulty, variant: number): Point[] {
  if (width < 10 || height < 10) return [];
  const layout = layouts[variant % layouts.length] ?? layouts[0];
  const centerY = Math.floor(height / 2);
  const left = Math.floor((width - layout[0].length) / 2);
  const obstacles: Point[] = [];
  for (const [row, cells] of layout.entries()) {
    // Keep a three-cell starting lane and a clear perimeter. Crop pairs
    // together on smaller boards so both halves offer the same routes.
    const distance = layout.length + 1 - row;
    if (centerY + distance >= height - 1) continue;
    for (let col = 0; col < cells.length; col++) {
      const x = left + col;
      if (x < 1 || x >= width - 1 || !layers[difficulty].includes(cells[col])) continue;
      obstacles.push({ x, y: centerY - distance }, { x: width - 1 - x, y: centerY + distance });
    }
  }
  return obstacles;
}
