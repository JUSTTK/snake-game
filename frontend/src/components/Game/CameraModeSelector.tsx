import React from 'react';
import { CameraMode, CAMERA_MODE_LABELS } from './CameraController';

interface CameraModeSelectorProps {
  cameraMode: CameraMode;
  onChange: (mode: CameraMode) => void;
}

export const CameraModeSelector: React.FC<CameraModeSelectorProps> = ({ cameraMode, onChange }) => (
  <div className="zoom-toggle" aria-label="镜头追踪模式">
    {(['comfort', 'tight'] as const).map((mode) => (
      <button type="button" key={mode} aria-pressed={cameraMode === mode} onClick={() => onChange(mode)}>
        {CAMERA_MODE_LABELS[mode]}
      </button>
    ))}
  </div>
);
