import React from 'react';
import { Button } from './Button';

interface SinglePlayerControlPanelProps {
  gameState: 'idle' | 'playing' | 'paused' | 'gameOver';
  onStart: () => void;
  onPause: () => void;
  onRestart: () => void;
}

export const SinglePlayerControlPanel: React.FC<SinglePlayerControlPanelProps> = ({
  gameState,
  onStart,
  onPause,
  onRestart,
}) => {
  const statusMap = {
    idle: { label: '待机就绪', color: 'var(--accent-cyan)' },
    playing: { label: '作战中', color: 'var(--accent-primary)' },
    paused: { label: '已暂停', color: 'var(--accent-yellow)' },
    gameOver: { label: '信号中断', color: 'var(--accent-red)' },
  };

  const currentStatus = statusMap[gameState] ?? { label: '未知状态', color: 'var(--text-muted)' };

  return (
    <div className="cyber-subcard flex flex-col gap-3 rounded-2xl p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          当前状态
        </span>
        <span
          className="font-mono-tech flex items-center gap-1.5 text-xs font-bold"
          style={{ color: currentStatus.color }}
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: currentStatus.color,
              boxShadow: `0 0 8px ${currentStatus.color}`,
            }}
          />
          {currentStatus.label}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        {gameState === 'idle' && (
          <Button onClick={onStart} size="md" className="w-full">
            启动引擎 · 开始游戏
          </Button>
        )}

        {gameState === 'playing' && (
          <Button onClick={onPause} size="md" className="w-full">
            暂停作战
          </Button>
        )}

        {gameState === 'paused' && (
          <Button onClick={onPause} size="md" className="w-full">
            恢复作战
          </Button>
        )}

        {(gameState === 'gameOver' || gameState === 'playing' || gameState === 'paused') && (
          <Button onClick={onRestart} variant="secondary" size="md" className="w-full">
            重新部署
          </Button>
        )}
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-1 border-t pt-2.5 text-[11px]"
        style={{ borderColor: 'var(--border-primary)', color: 'var(--text-muted)' }}
      >
        <span>
          <kbd className="font-mono-tech rounded border border-slate-600/60 bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-cyan-300">
            WASD / ↑↓←→
          </kbd>{' '}
          转向
        </span>
        <span>
          <kbd className="font-mono-tech rounded border border-slate-600/60 bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-cyan-300">
            SPACE
          </kbd>{' '}
          暂停
        </span>
      </div>
    </div>
  );
};
