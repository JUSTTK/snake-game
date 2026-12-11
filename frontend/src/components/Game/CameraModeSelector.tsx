import React from 'react';
import { CameraMode, CAMERA_MODE_LABELS } from './CameraController';

interface CameraModeSelectorProps {
  cameraMode: CameraMode;
  onChange: (mode: CameraMode) => void;
}

export const CameraModeSelector: React.FC<CameraModeSelectorProps> = ({
  cameraMode,
  onChange,
}) => {
  return (
    <div className="cyber-subcard rounded-2xl p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
          镜头追踪模式
        </p>
        <span className="font-mono-tech text-[10px] uppercase tracking-widest text-cyan-400/80">
          OPTICS
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(['tight', 'comfort'] as CameraMode[]).map((mode) => {
          const active = cameraMode === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => onChange(mode)}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition-all ${
                active
                  ? 'cyber-btn-primary'
                  : 'cyber-btn-ghost opacity-80 hover:opacity-100'
              }`}
            >
              {CAMERA_MODE_LABELS[mode]}
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
        紧跟模式响应更快，舒适模式平滑阻尼更低眩晕。
      </p>
    </div>
  );
};
