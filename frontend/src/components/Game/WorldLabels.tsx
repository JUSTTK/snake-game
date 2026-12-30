import { useMemo, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import type { Point } from '../../types/game';

export interface WorldLabelsProps {
  warning?: RefObject<HTMLDivElement>;
  warningCell?: Point;
  bonus?: RefObject<HTMLDivElement>;
  ring?: Point;
  cellSize: number;
}

// Project in the same frame as the camera, without React renders or DOM layout reads.
// Damage warnings take priority if a label would cover the optional ring.
export function WorldLabels({ warning, warningCell, bonus, ring, cellSize }: WorldLabelsProps) {
  const point = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size: { width, height } }) => {
    const danger = warning?.current;
    const award = bonus?.current;
    if (!danger && !award) return;
    camera.updateMatrixWorld();
    let wx = -Infinity;
    let wy = -Infinity;
    const project = (cell: Point, el: HTMLDivElement, critical: boolean) => {
      point.set((cell.x + 0.5) * cellSize, cellSize * 0.56, (cell.y + 0.5) * cellSize).project(camera);
      const x = (point.x + 1) * width / 2;
      const ground = (1 - point.y) * height / 2;
      // Estimate the projected radius in screen space, also at a steep top-down angle.
      const cameraZ = point.z;
      const dx = (cell.x + 0.5) * cellSize - camera.position.x;
      const dz = (cell.y + 0.5) * cellSize - camera.position.z;
      const distance = Math.hypot(dx, camera.position.y - cellSize * 0.56, dz);
      const radius = Math.max(13, height * camera.projectionMatrix.elements[5] * cellSize * 0.29 / distance);
      const top = height < 500 ? 65 : 96;
      const flip = ground - radius - 44 < top;
      const y = flip ? ground + radius + 13 : ground - radius - 43;
      const behind = cameraZ > 1 || cameraZ < -1;
      if (!critical && (behind || x < 36 || x > width - 36 || y < top || y > height - 45 ||
        (Math.abs(x - wx) < 121 && Math.abs(y - wy) < 46))) {
        el.style.visibility = 'hidden';
        return;
      }
      const left = behind ? width / 2 : Math.min(width - 78, Math.max(78, x));
      const pos = behind ? height * 0.72 : Math.min(height - 53, Math.max(top, y));
      if (critical) { wx = left; wy = pos; }
      el.style.visibility = 'visible';
      el.style.transform = 'translate3d(' + Math.round(left) + 'px,' + Math.round(pos) + 'px,0) translateX(-50%)';
      if (el.dataset.below !== String(flip)) el.dataset.below = String(flip);
    };
    if (warningCell && danger) project(warningCell, danger, true);
    if (ring && award) project(ring, award, false);
  });
  return null;
}
