import React from 'react';
import { Room } from '../../types/game';
import { CameraMode, VIEW_MODE_LABELS, VIEW_MODES, ViewMode } from './CameraController';
import { TacticalRadar } from './TacticalRadar';
import { ThreeJSGameBoard } from './ThreeJSGameBoard';

interface MultiViewBoardProps {
  room: Room;
  cellSize?: number;
  selectedView: ViewMode;
  cameraMode: CameraMode;
  onSelectView: (viewMode: ViewMode) => void;
  focusSnakeId?: string;
  overlay?: React.ReactNode;
}

const VIEW_DESCRIPTIONS: Record<ViewMode, { code: string; desc: string }> = {
  isometric: { code: 'ISO-45°', desc: '经典斜俯立体视角，兼顾立体纵深与全局预判' },
  top: { code: 'TOP-90°', desc: '垂直战术俯瞰视角，精准走位无视觉死角' },
  perspective: { code: 'FPV-3D', desc: '低空沉浸追尾视角，支持鼠标拖拽环绕观察' },
};

export const MultiViewBoard: React.FC<MultiViewBoardProps> = ({
  room,
  cellSize = 1.2,
  selectedView,
  cameraMode,
  onSelectView,
  focusSnakeId,
  overlay,
}) => {
  const secondaryViews = VIEW_MODES.filter((mode) => mode !== selectedView);

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_17.5rem]">
      {/* Dedicated High-FPS Primary 3D WebGL Viewport */}
      <section className="cyber-panel hud-brackets flex flex-col overflow-hidden rounded-2xl">
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
          style={{ borderColor: 'var(--border-primary)' }}
        >
          <div className="flex items-center gap-3">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#00f5a0]" />
            <div>
              <p
                className="font-mono-tech text-[10px] uppercase tracking-[0.26em]"
                style={{ color: 'var(--accent-cyan)' }}
              >
                CAM-01 // {VIEW_DESCRIPTIONS[selectedView].code} · 60FPS ENGINE
              </p>
              <h2
                className="text-sm font-bold tracking-wide sm:text-base"
                style={{ color: 'var(--text-primary)' }}
              >
                {VIEW_MODE_LABELS[selectedView]}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {VIEW_MODES.map((mode) => {
              const active = mode === selectedView;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onSelectView(mode)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/60'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                  }`}
                >
                  {VIEW_MODE_LABELS[mode]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="relative h-[56vh] min-h-[400px] sm:h-[66vh] xl:h-[76vh]">
          <ThreeJSGameBoard
            room={room}
            cellSize={cellSize}
            viewMode={selectedView}
            cameraMode={cameraMode}
            allowOrbitControls
            focusSnakeId={focusSnakeId}
          />
          {overlay}
        </div>
      </section>

      {/* Right Column: Zero-Lag 2D Tactical Radar + Instant Camera Switchers */}
      <div className="flex flex-col gap-3.5">
        {/* Live Zero-Lag 2D Cyber Tactical Radar */}
        <section
          className="cyber-panel overflow-hidden rounded-2xl"
          style={{ borderColor: 'rgba(0, 217, 245, 0.38)' }}
        >
          <div
            className="flex items-center justify-between border-b px-3.5 py-2.5"
            style={{ borderColor: 'rgba(0, 217, 245, 0.2)' }}
          >
            <div>
              <p className="font-mono-tech text-[10px] uppercase tracking-[0.22em] text-cyan-400">
                RADAR // LIVE OVERVIEW
              </p>
              <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                全地图战术雷达
              </h3>
            </div>
            <span className="font-mono-tech rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
              实时定位
            </span>
          </div>
          <TacticalRadar room={room} focusSnakeId={focusSnakeId} />
        </section>

        {/* Sleek Interactive Camera Angle Switcher Cards (Zero extra WebGL overhead) */}
        <div className="cyber-panel flex flex-col gap-2.5 rounded-2xl p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
              快速切换视角
            </p>
            <span className="font-mono-tech text-[10px] text-cyan-400/80">CAMERAS</span>
          </div>

          {secondaryViews.map((mode, idx) => (
            <button
              key={mode}
              type="button"
              onClick={() => onSelectView(mode)}
              className="cyber-subcard group rounded-xl p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-cyan-400/60 hover:shadow-[0_0_18px_rgba(0,217,245,0.16)]"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-cyan-400/80">
                  CAM-0{idx + 2} · {VIEW_DESCRIPTIONS[mode].code}
                </span>
                <span className="font-mono-tech rounded border border-cyan-400/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-300 transition group-hover:bg-cyan-400/20">
                  切换 →
                </span>
              </div>
              <h4 className="mt-1 text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                {VIEW_MODE_LABELS[mode]}
              </h4>
              <p className="mt-1 text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {VIEW_DESCRIPTIONS[mode].desc}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
