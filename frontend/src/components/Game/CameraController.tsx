import React, { useMemo, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export type ViewMode = 'top' | 'isometric' | 'perspective';
export type CameraMode = 'tight' | 'comfort';

// eslint-disable-next-line react-refresh/only-export-components
export const VIEW_MODES: ViewMode[] = ['isometric', 'top', 'perspective'];
// eslint-disable-next-line react-refresh/only-export-components
export const VIEW_MODE_LABELS: Record<ViewMode, string> = {
  top: '俯视图',
  isometric: '等轴视角',
  perspective: '透视跟随',
};
// eslint-disable-next-line react-refresh/only-export-components
export const CAMERA_MODE_LABELS: Record<CameraMode, string> = { tight: '紧跟模式', comfort: '舒适模式' };

interface CameraControllerProps {
  width: number;
  height: number;
  cellSize: number;
  viewMode: ViewMode;
  cameraMode: CameraMode;
  focusPoint: [number, number, number];
  visibleSpan: number;
  preparing?: boolean;
  allowOrbitControls?: boolean;
}

export const CameraController: React.FC<CameraControllerProps> = ({
  width,
  height,
  cellSize,
  viewMode,
  cameraMode,
  focusPoint,
  visibleSpan,
  preparing = false,
  allowOrbitControls,
}) => {
  const controls = useRef<React.ElementRef<typeof OrbitControls>>(null);
  const lastMode = useRef<ViewMode>();
  const lastZoom = useRef<CameraMode>();
  const scratch = useMemo(
    () => ({
      look: new THREE.Vector3(),
      desired: new THREE.Vector3(),
      offset: new THREE.Vector3(),
      start: new THREE.Vector3(),
    }),
    []
  );
  const orbit = viewMode === 'perspective' && allowOrbitControls;
  useFrame(({ camera, size }, delta) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const { look, desired, offset, start } = scratch;
    const changed = lastMode.current !== viewMode;
    const tight = cameraMode === 'tight';
    const map = viewMode === 'top' && !tight;
    const aspect = size.width / Math.max(1, size.height);
    const alpha = changed ? 1 : 1 - Math.exp(-Math.min(0.1, delta) * (tight ? 16 : 8));
    const fov = viewMode === 'perspective' ? 42 : 34;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    // Keep the launch panel clear of the board, including phone landscape.
    const sidePanel = preparing && size.height <= 480 && aspect > 1;
    const toolbar = Math.min(0.22, (size.width < 600 ? 74 : 110) / size.height);
    const footer = Math.min(0.43, (preparing && !sidePanel ? (size.height <= 630 ? 200 : 278) : 64) / size.height);
    const shift = sidePanel ? Math.min(0.45, 334 / size.width) : 0;
    const span = map
      ? cellSize * Math.max((height + 1.6) / (1 - toolbar - footer), (width + 1.6) / (aspect * (1 - shift)))
      : visibleSpan / Math.min(1, Math.max(0.5, aspect * 0.93));
    const distance = span / (2 * Math.tan(THREE.MathUtils.degToRad(fov * 0.5)));
    if (map) {
      desired.set((width * cellSize - span * aspect * shift) / 2, 0, (height * cellSize - span * (toolbar - footer)) / 2);
    } else {
      desired.fromArray(focusPoint);
      if (sidePanel) desired.x -= span * aspect * shift / 2;
      if (preparing && !sidePanel && size.height < 740) desired.z += span * 0.12;
    }
    start.copy(look);
    look.lerp(desired, alpha);
    if (viewMode === 'top') {
      // The focus already glides in X/Z. Smoothing those axes again would
      // make lookAt yaw towards the moving focus and rotate the controls.
      const altitude = THREE.MathUtils.lerp(camera.position.y, look.y + distance, alpha);
      camera.position.set(look.x, altitude, look.z);
      camera.rotation.set(-Math.PI / 2, 0, 0);
    } else if (orbit && !changed && lastZoom.current === cameraMode && controls.current) {
      // Translate the orbit pivot and camera as a pair. Retain user zoom and yaw.
      camera.position.add(look).sub(start);
      controls.current.target.copy(look);
    } else {
      if (viewMode === 'perspective') offset.set(-0.2, 0.51, 1);
      else offset.set(-0.49, 1.19, 1);
      offset.setLength(distance).add(look);
      if (changed || orbit) camera.position.copy(offset);
      else camera.position.lerp(offset, alpha);
      camera.lookAt(look);
      if (controls.current) controls.current.target.copy(look);
    }
    lastZoom.current = cameraMode;
    lastMode.current = viewMode;
  }, -3);

  return orbit ? (
    <OrbitControls
      ref={controls}
      enableDamping
      dampingFactor={0.09}
      enablePan={false}
      minDistance={cellSize * 4}
      maxDistance={cellSize * Math.max(width, height) * 3}
      maxPolarAngle={Math.PI * 0.45}
      rotateSpeed={0.46}
    />
  ) : null;
};
