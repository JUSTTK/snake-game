import { render } from '@testing-library/react';
import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { CameraController, type CameraMode } from '../components/Game/CameraController';

type Frame = (
  state: { camera: PerspectiveCamera; size: { width: number; height: number } },
  delta: number
) => void;
let frame: Frame;
vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: Frame) => {
    frame = callback;
  },
}));
vi.mock('@react-three/drei', () => ({ OrbitControls: () => null }));

it('keeps world up and right aligned with the screen through tight overhead turns and zoom changes', () => {
  const size = { width: 900, height: 600 };
  const camera = new PerspectiveCamera(34, size.width / size.height, 0.1, 300);
  const view = (x: number, z: number, mode: CameraMode) => (
    <CameraController
      width={20}
      height={20}
      cellSize={1}
      viewMode="top"
      cameraMode={mode}
      focusPoint={[x, 0.24, z]}
      visibleSpan={6.5}
    />
  );
  const { rerender, unmount } = render(view(10, 10, 'comfort'));
  frame({ camera, size }, 1 / 60);
  const overheadHeight = camera.position.y;
  for (const [x, z] of [
    [12, 10],
    [12, 8],
    [10, 8],
    [10, 9],
  ]) {
    rerender(view(x, z, 'tight'));
    // Check during the glide, when a lagging camera can yaw around its moving target.
    for (let i = 0; i < 9; i++) {
      frame({ camera, size }, 1 / 60);
      camera.updateMatrixWorld();
      const center = new Vector3(x, 0, z).project(camera);
      const right = new Vector3(x + 1, 0, z).project(camera);
      const up = new Vector3(x, 0, z - 1).project(camera);
      expect(right.x).toBeGreaterThan(center.x);
      expect(right.y).toBeCloseTo(center.y, 6);
      expect(up.y).toBeGreaterThan(center.y);
      expect(up.x).toBeCloseTo(center.x, 6);
    }
    expect(camera.position.x).toBeCloseTo(x, 0);
    expect(camera.position.z).toBeCloseTo(z, 0);
  }
  const tightHeight = camera.position.y;
  expect(tightHeight).toBeLessThan(overheadHeight);
  rerender(view(10, 9, 'comfort'));
  frame({ camera, size }, 1 / 60);
  expect(camera.position.y).toBeGreaterThan(tightHeight);
  expect(camera.position.y).toBeLessThan(overheadHeight);
  unmount();
});
