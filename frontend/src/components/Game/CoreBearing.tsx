import { memo, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector4 } from 'three';
import { FOOD_MARKER_COLOR, type Food } from '../../types/game';

interface BearingProps {
  marker: RefObject<SVGGElement>;
  food: Food;
}

export const BearingMarker = memo(({ marker, food }: BearingProps) => (
  <svg
    aria-hidden
    width="100%"
    height="100%"
    style={{ position: 'absolute', inset: 0, pointerEvents: 'none', color: FOOD_MARKER_COLOR[food.type] }}
  >
    <g ref={marker} data-layer="core-bearing" visibility="hidden" transform="translate(0 0) rotate(0)">
      <circle r="15" fill="#06101e" fillOpacity=".94" stroke="currentColor" strokeOpacity=".8" />
      <circle cx="-4" r="8" fill="currentColor" opacity=".22" />
      <circle cx="-4" r="4.5" fill="currentColor" />
      <path d="M3 -6 L9 0 L3 6" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" />
    </g>
  </svg>
));

export const CoreBearing = memo(({ marker, food, cellSize }: BearingProps & { cellSize: number }) => {
  const clip = useMemo(() => new Vector4(), []);
  const last = useRef({ x: 0, y: 0, angle: 0 });
  useFrame(({ camera, size }) => {
    const icon = marker.current;
    if (!icon) return;
    camera.updateMatrixWorld();
    // Keep homogeneous coordinates. Dividing by negative w mirrors directions
    // for targets behind the camera, and w can be zero during orbit.
    clip.set((food.pos.x + 0.5) * cellSize, 0.56 * cellSize, (food.pos.y + 0.5) * cellSize, 1);
    clip.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    if (Math.abs(clip.x) <= clip.w && Math.abs(clip.y) <= clip.w && Math.abs(clip.z) <= clip.w) {
      if (icon.style.visibility) icon.style.visibility = '';
      return;
    }

    const halfW = size.width / 2;
    const halfH = size.height / 2;
    const dx = clip.x * halfW;
    const dy = -clip.y * halfH || (dx ? 0 : 1);
    // Keep the marker inside the playfield, clear of camera tabs and warnings.
    const inset = dy < 0 ? 84 : 60 + size.height * 0.04;
    const scale = Math.min((halfW - 23) / Math.abs(dx), (halfH - inset) / Math.abs(dy));
    const x = Math.round(halfW + dx * scale);
    const y = Math.round(halfH + dy * scale);
    const angle = Math.round(Math.atan2(dy, dx) * 180 / Math.PI);
    const previous = last.current;
    const transforms = icon.transform.baseVal;
    if (x !== previous.x || y !== previous.y) transforms.getItem(0).setTranslate(x, y);
    if (angle !== previous.angle) transforms.getItem(1).setRotate(angle, 0, 0);
    previous.x = x;
    previous.y = y;
    previous.angle = angle;
    if (!icon.style.visibility) icon.style.visibility = 'visible';
  });
  return null;
});
