import React, { useEffect, useRef, useState } from 'react';
import type { Direction, Room } from '../../types/game';
import { collisionAlert } from '../../utils/barriers';
import { CameraMode, VIEW_MODE_LABELS, VIEW_MODES, ViewMode } from './CameraController';
import { ThreeJSGameBoard } from './ThreeJSGameBoard';

import { CameraModeSelector } from './CameraModeSelector';
import { Icon } from '../Common/Arcade';
import { useSettingsStore } from '../../store/settingsStore';
import { isTypingTarget } from '../../utils/direction';

const hazardNames = { barrier: '障碍', edge: '边界', self: '蛇身' };

interface MultiViewBoardProps {
  room: Room;
  cellSize?: number;
  selectedView: ViewMode;
  cameraMode: CameraMode;
  onChangeCamera?: (mode: CameraMode) => void;
  ringBonus?: number;
  streak?: number;
  onSelectView: (viewMode: ViewMode) => void;
  focusSnakeId?: string;
  shieldSaved?: boolean;
  overlay?: React.ReactNode;
  onSwipe?: (direction: Direction) => void;
}

export const MultiViewBoard: React.FC<MultiViewBoardProps> = ({
  room,
  cellSize = 1.2,
  selectedView,
  cameraMode,
  onSelectView,
  onChangeCamera,
  ringBonus,
  streak,
  focusSnakeId,
  shieldSaved = false,
  overlay,
  onSwipe,
}) => {
  const [open, setOpen] = useState(false);
  const cameraPanel = useRef<HTMLDivElement>(null);
  const warning = useRef<HTMLDivElement>(null);
  const bonus = useRef<HTMLDivElement>(null);
  const custom = useSettingsStore((state) => state.controlScheme === 'custom');
  const cameraEnabled = room.game_state === 'PLAYING' || room.game_state === 'WAITING';
  useEffect(() => {
    if (!cameraEnabled) setOpen(false);
  }, [cameraEnabled]);

  useEffect(() => {
    if (!cameraEnabled) return;
    const close = (e: PointerEvent) => {
      if (!cameraPanel.current?.contains(e.target as Node)) setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (open && e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.altKey || e.metaKey || custom ||
          isTypingTarget(e.target) || document.querySelector('[aria-modal="true"], .fixed.inset-0')) return;
      const index = ['1', '2', '3'].indexOf(e.key);
      if (index !== -1) onSelectView(VIEW_MODES[index]);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', handleKey);
    };
  }, [cameraEnabled, custom, onSelectView, open]);

  const start = useRef<{ x: number; y: number } | null>(null);
  const focus = room.players.find((s) => s.id === focusSnakeId);
  const hazard = shieldSaved ? undefined : collisionAlert(room, focus);
  return (
    <section className="viewport" data-overview={selectedView === 'top' && cameraMode === 'comfort'}>
      {cameraEnabled && (
        <div className="camera-switch" ref={cameraPanel}>
          <button
            type="button"
            className="hud-circle"
            aria-label="游戏视角"
            title="游戏视角"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Icon name="camera" />
          </button>
          {open && (
            <div className="camera-menu">
              {VIEW_MODES.map((mode, i) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={mode === selectedView}
                  onClick={() => onSelectView(mode)}
                >
                  {VIEW_MODE_LABELS[mode]}
                  {!custom && <kbd aria-hidden>{i + 1}</kbd>}
                </button>
              ))}
              {onChangeCamera && <CameraModeSelector cameraMode={cameraMode} onChange={onChangeCamera} />}
            </div>
          )}
        </div>
      )}
      <div
        className="playfield"
        style={{ touchAction: 'none' }}
        onTouchStart={(e) => {
          const finger = e.touches[0];
          start.current = e.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null;
        }}
        onTouchMove={(e) => {
          const finger = e.touches[0];
          if (!start.current || !finger || !onSwipe) return;
          const dx = finger.clientX - start.current.x,
            dy = finger.clientY - start.current.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
          onSwipe(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'RIGHT' : 'LEFT') : dy > 0 ? 'DOWN' : 'UP');
          start.current = { x: finger.clientX, y: finger.clientY };
        }}
        onTouchEnd={() => {
          start.current = null;
        }}
        onTouchCancel={() => {
          start.current = null;
        }}
      >
        <ThreeJSGameBoard
          room={room}
          shieldSaved={shieldSaved}
          warning={warning}
          warningCell={shieldSaved ? focus?.body[0] : hazard?.cell}
          bonus={bonus}
          streak={streak}
          cellSize={cellSize}
          viewMode={selectedView}
          cameraMode={cameraMode}
          allowOrbitControls={
            typeof window !== 'undefined' && window.matchMedia?.('(pointer:fine)').matches
          }
          focusSnakeId={focusSnakeId}
        />
      </div>
      {room.game_state === 'PLAYING' && room.pulseRing && ringBonus && (
        <div className="world-label ring-bonus" ref={bonus}>穿环 <b>+{ringBonus}</b></div>
      )}
      {(shieldSaved || hazard) && room.game_state === 'PLAYING' && (
        <div className="world-label barrier-alert" ref={warning} data-urgent={!hazard || hazard.steps <= 1}>
          {hazard?.steps ? (
            <>
              <span aria-hidden>⚠</span> 前方{hazardNames[hazard.kind]} <b>{hazard.steps} 格</b>
            </>
          ) : shieldSaved || focus?.alive ? (
            '护盾抵挡 · 立即转向'
          ) : (
            '撞上障碍 · 已出局'
          )}
        </div>
      )}
      {overlay}
    </section>
  );
};
