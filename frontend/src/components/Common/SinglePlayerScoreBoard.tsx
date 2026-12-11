import React from 'react';

interface SinglePlayerScoreBoardProps {
  score: number;
  highScore: number;
}

export const SinglePlayerScoreBoard: React.FC<SinglePlayerScoreBoardProps> = ({
  score,
  highScore,
}) => {
  return (
    <div className="cyber-subcard rounded-2xl p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
          战绩遥测
        </h3>
        <span className="font-mono-tech text-[10px] uppercase tracking-widest text-emerald-400/80">
          TELEMETRY
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2.5">
          <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            当前分数
          </p>
          <p className="font-mono-tech text-glow-primary mt-0.5 text-2xl font-bold" style={{ color: 'var(--accent-primary)' }}>
            {score}
          </p>
        </div>
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2.5">
          <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            最高纪录
          </p>
          <p className="font-mono-tech mt-0.5 text-2xl font-bold" style={{ color: 'var(--accent-yellow)' }}>
            {highScore}
          </p>
        </div>
      </div>
    </div>
  );
};
