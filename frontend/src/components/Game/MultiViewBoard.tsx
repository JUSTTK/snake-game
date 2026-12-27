import React, { useRef } from 'react';
import type { Direction, Room } from '../../types/game';
import { collisionAlert } from '../../utils/barriers';
import { CameraMode, VIEW_MODE_LABELS, VIEW_MODES, ViewMode } from './CameraController';
import { ThreeJSGameBoard } from './ThreeJSGameBoard';

const hazardNames = { barrier: '障碍', edge: '边界', self: '蛇身' };

interface MultiViewBoardProps {
  room: Room;
  cellSize?: number;
  selectedView: ViewMode;
  cameraMode: CameraMode;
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
  focusSnakeId,
  shieldSaved = false,
  overlay,
  onSwipe,
}) => {
  const start = useRef<{ x: number; y: number } | null>(null);
  const focus = room.players.find((s) => s.id === focusSnakeId);
  const hazard = shieldSaved ? undefined : collisionAlert(room, focus);
  return (
    <section className="viewport" data-overview={selectedView === 'top' && cameraMode === 'comfort'}>
      <div className="cameras" aria-label="游戏视角">
        {VIEW_MODES.map((mode, i) => (
          <button
            key={mode}
            type="button"
            aria-pressed={mode === selectedView}
            onClick={() => onSelectView(mode)}
          >
            <small aria-hidden>0{i + 1}</small>
            {VIEW_MODE_LABELS[mode]}
          </button>
        ))}
      </div>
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
          cellSize={cellSize}
          viewMode={selectedView}
          cameraMode={cameraMode}
          allowOrbitControls={
            typeof window !== 'undefined' && window.matchMedia?.('(pointer:fine)').matches
          }
          focusSnakeId={focusSnakeId}
        />
      </div>
      {(shieldSaved || hazard) && room.game_state === 'PLAYING' && (
        <div className="barrier-alert" data-urgent={!hazard || hazard.steps <= 1}>
          {hazard?.steps ? (
            <>
              前方{hazardNames[hazard.kind]} <b>{hazard.steps} 格</b>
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
