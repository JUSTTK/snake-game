import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useKeyPress } from '../../hooks/useKeyPress';
import { soundManager } from '../../services/soundManager';
import { useGameStore } from '../../store/gameStore';
import { ControlPanel } from '../Common/ControlPanel';
import { ScoreBoard } from '../Common/ScoreBoard';
import { CameraModeSelector } from './CameraModeSelector';
import { CameraMode, ViewMode } from './CameraController';
import { MultiViewBoard } from './MultiViewBoard';

const getStateLabel = (state: string) => {
  switch (state) {
    case 'WAITING':
      return '等待开始';
    case 'PLAYING':
      return '进行中';
    case 'PAUSED':
      return '已暂停';
    case 'FINISHED':
      return '已结束';
    default:
      return state;
  }
};

export const GameUI: React.FC = () => {
  const navigate = useNavigate();
  const { room, mySnakeId, connected, error } = useGameStore();
  const [viewMode, setViewMode] = useState<ViewMode>('isometric');
  const [cameraMode, setCameraMode] = useState<CameraMode>('comfort');

  useKeyPress();

  useEffect(() => {
    soundManager.initialize();
  }, []);

  const disconnectTimer = useRef<number | null>(null);
  useEffect(() => {
    if (disconnectTimer.current !== null) {
      clearTimeout(disconnectTimer.current);
      disconnectTimer.current = null;
    }
    return () => {
      disconnectTimer.current = window.setTimeout(() => {
        useGameStore.getState().disconnect();
      }, 0);
    };
  }, []);

  useEffect(() => {
    soundManager.setBackgroundMusicActive(room?.game_state === 'PLAYING');
    return () => soundManager.setBackgroundMusicActive(false);
  }, [room?.game_state]);

  if (!room) {
    return (
      <div className="cyber-bg flex min-h-screen items-center justify-center px-4">
        <div className="cyber-panel hud-brackets w-full max-w-sm rounded-2xl p-6 text-center">
          <div className="mx-auto mb-3 h-3 w-3 animate-ping rounded-full bg-cyan-400" />
          <div className="font-display mb-2 text-lg font-bold text-white">正在接入全息房间...</div>
          <div className="font-mono-tech text-xs text-slate-400">
            连接状态：{connected ? '已连接' : '未连接'}
          </div>
          {error && <div className="mt-2 text-xs text-rose-400">错误：{error}</div>}
          <button
            type="button"
            onClick={() => navigate('/multiplayer')}
            className="cyber-btn-ghost mt-5 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            返回联机大厅
          </button>
        </div>
      </div>
    );
  }

  const stateBadgeStyle =
    room.game_state === 'WAITING'
      ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
      : room.game_state === 'PLAYING'
        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
        : room.game_state === 'PAUSED'
          ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
          : 'border-rose-400/50 bg-rose-500/15 text-rose-300';

  const mySnake = mySnakeId
    ? room.players.find((snake) => snake.id === mySnakeId)
    : undefined;
  const shieldTicks = mySnake?.shield_timer ?? mySnake?.shieldTimer ?? 0;
  const slowTicks = mySnake?.slow_timer ?? mySnake?.slowTimer ?? 0;

  return (
    <div className="cyber-bg min-h-screen px-3 py-3 text-white sm:px-5 sm:py-4">
      <div className="mx-auto flex max-w-[1840px] flex-col gap-4">
        {/* Compact Tactical Multiplayer Top Bar */}
        <header className="cyber-panel rounded-2xl px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="cyber-btn-ghost rounded-xl px-3 py-1.5 text-xs font-semibold"
              >
                ← 大厅
              </button>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="font-display text-glow-cyan bg-gradient-to-r from-emerald-300 to-cyan-300 bg-clip-text text-lg font-extrabold tracking-wider text-transparent sm:text-xl">
                    NEON SNAKE 3D
                  </h1>
                  <span className="font-mono-tech rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-bold tracking-widest text-cyan-300">
                    ROOM: {room.name || room.id}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="font-mono-tech text-xs text-slate-400">
                在线 {room.players.length}/4
              </span>
              <span className={`font-mono-tech rounded-full border px-3.5 py-1 text-xs font-bold ${stateBadgeStyle}`}>
                {getStateLabel(room.game_state)}
              </span>
            </div>
          </div>
        </header>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <MultiViewBoard
            room={room}
            cellSize={1.2}
            selectedView={viewMode}
            cameraMode={cameraMode}
            onSelectView={setViewMode}
            focusSnakeId={mySnakeId || undefined}
          />

          <aside className="cyber-panel hud-brackets flex flex-col gap-4 rounded-2xl p-4">
            {(mySnake?.shielded || mySnake?.slowed) && (
              <div className="flex flex-col gap-2">
                {mySnake.shielded && (
                  <div className="font-mono-tech flex items-center justify-between rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300">
                    <span>🛡️ AEGIS 护盾生效</span>
                    <span>{shieldTicks} TICK</span>
                  </div>
                )}
                {mySnake.slowed && (
                  <div className="font-mono-tech flex items-center justify-between rounded-xl border border-sky-400/50 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-300">
                    <span>❄️ CRYO 减速力场</span>
                    <span>{slowTicks} TICK</span>
                  </div>
                )}
              </div>
            )}

            <CameraModeSelector cameraMode={cameraMode} onChange={setCameraMode} />

            <div className="cyber-subcard rounded-2xl p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wider text-white">对局信息</h3>
                <span className="font-mono-tech text-[10px] text-cyan-400/80">
                  PLAYERS {room.players.length}/4
                </span>
              </div>
              <div className="mb-4 space-y-1.5">
                {room.players.map((player) => (
                  <div
                    key={player.id}
                    className="flex items-center justify-between rounded-xl border border-slate-700/50 bg-slate-900/60 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-white">
                      {player.name} {player.id === mySnakeId ? '(你)' : ''}
                    </span>
                    <span
                      className={`font-mono-tech rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        player.alive
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {player.alive ? '存活' : '出局'}
                    </span>
                  </div>
                ))}
              </div>

              <ControlPanel
                roomID={room.id}
                playerID={mySnakeId || ''}
                playerName={
                  mySnakeId
                    ? room.players.find((snake) => snake.id === mySnakeId)?.name || '玩家'
                    : '玩家'
                }
              />
            </div>

            <ScoreBoard players={room.players} mySnakeId={mySnakeId} />
          </aside>
        </div>
      </div>
    </div>
  );
};
