import React from 'react';
import { Snake } from '../../types/game';

interface ScoreBoardProps {
  players: Snake[];
  mySnakeId: string | null;
}

export const ScoreBoard: React.FC<ScoreBoardProps> = ({ players, mySnakeId }) => {
  return (
    <div className="cyber-subcard rounded-2xl p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
          排行榜
        </h3>
        <span className="font-mono-tech text-[10px] uppercase tracking-widest text-cyan-400/80">
          RANKING
        </span>
      </div>
      <div className="space-y-2">
        {players
          .slice()
          .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
          .map((player, index) => {
            const isMe = player.id === mySnakeId;
            return (
              <div
                key={player.id ?? `${player.player_id}-${index}`}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 transition-colors ${
                  isMe
                    ? 'border-emerald-400/50 bg-emerald-500/15'
                    : 'border-slate-700/50 bg-slate-900/60'
                }`}
              >
                <div className="flex items-center space-x-2">
                  <span className="font-mono-tech text-sm font-medium text-white">
                    #{index + 1} {player.name ?? '玩家'}
                  </span>
                  {isMe && (
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-xs font-semibold text-emerald-300">
                      (你)
                    </span>
                  )}
                </div>
                <span className="font-mono-tech text-base font-bold text-cyan-300">
                  {player.score ?? 0}
                </span>
              </div>
            );
          })}
      </div>
    </div>
  );
};
