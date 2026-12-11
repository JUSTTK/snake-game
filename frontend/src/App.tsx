import { Suspense, lazy, useState } from 'react';
import { BrowserRouter as Router, Route, Routes, useNavigate } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useGameStore } from './store/gameStore';

const SinglePlayerGame = lazy(() =>
  import('./components/SinglePlayerGame').then((module) => ({
    default: module.SinglePlayerGame,
  }))
);

const GameUI = lazy(() =>
  import('./components/Game/GameUI').then((module) => ({
    default: module.GameUI,
  }))
);

const RouteLoading = () => (
  <div className="cyber-bg flex min-h-screen items-center justify-center">
    <div className="cyber-panel hud-brackets flex items-center gap-3 rounded-2xl px-7 py-5 text-sm">
      <span className="h-3 w-3 animate-ping rounded-full bg-cyan-400" />
      <span className="font-mono-tech tracking-wider text-cyan-200">
        INITIALIZING 3D ARENA... 正在加载游戏场景
      </span>
    </div>
  </div>
);

const ModeSelectionPage = () => {
  const navigate = useNavigate();

  return (
    <div className="cyber-bg relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-10">
      {/* Ambient orbital glow rings */}
      <div
        className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[420px] -translate-x-1/2 rounded-full opacity-25 blur-3xl"
        style={{ background: 'radial-gradient(circle, var(--accent-cyan), transparent 70%)' }}
      />
      <div
        className="pointer-events-none absolute -bottom-32 right-1/4 h-[360px] w-[360px] rounded-full opacity-20 blur-3xl"
        style={{ background: 'radial-gradient(circle, var(--accent-primary), transparent 70%)' }}
      />

      <div className="cyber-panel hud-brackets relative z-10 w-full max-w-xl rounded-3xl p-8 sm:p-10">
        {/* Top telemetry strip */}
        <div className="mb-6 flex items-center justify-between text-[11px] font-mono-tech uppercase tracking-[0.22em] text-cyan-400/80">
          <span className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#00f5a0]" />
            SYSTEM ONLINE
          </span>
          <span>WEBGL 3D · MULTI-VIEW HUD</span>
        </div>

        {/* Hero title */}
        <div className="mb-8 text-center">
          <h1 className="font-display text-glow-cyan bg-gradient-to-r from-emerald-300 via-cyan-300 to-sky-400 bg-clip-text text-4xl font-extrabold tracking-wider text-transparent sm:text-5xl">
            NEON SNAKE 3D
          </h1>
          <p className="mt-2 text-base font-semibold tracking-[0.2em]" style={{ color: 'var(--text-primary)' }}>
            赛博机甲 · 全息三视角贪吃蛇
          </p>
          <p className="mt-2 text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
            选择作战模式进入 3D 全息竞技场，支持三视角联动与实时雷达总览
          </p>
        </div>

        {/* Mode selection cards */}
        <div className="grid gap-4 sm:grid-cols-2">
          <button
            onClick={() => navigate('/single-player')}
            className="group cyber-subcard relative overflow-hidden rounded-2xl p-5 text-left transition-all duration-200 hover:-translate-y-1 hover:border-emerald-400/70 hover:shadow-[0_0_28px_rgba(0,245,160,0.2)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono-tech rounded-md bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold tracking-widest text-emerald-300">
                SOLO // 01
              </span>
              <span className="text-lg text-emerald-400 transition-transform group-hover:translate-x-1">
                →
              </span>
            </div>
            <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              单机模式
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              离线极速开局，含五种能量核心道具、成就系统与最高分记录。
            </p>
            <div className="mt-4 h-1 w-12 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-300 group-hover:w-full" />
          </button>

          <button
            onClick={() => navigate('/multiplayer')}
            className="group cyber-subcard relative overflow-hidden rounded-2xl p-5 text-left transition-all duration-200 hover:-translate-y-1 hover:border-cyan-400/70 hover:shadow-[0_0_28px_rgba(0,217,245,0.22)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono-tech rounded-md bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold tracking-widest text-cyan-300">
                ARENA // 02
              </span>
              <span className="text-lg text-cyan-400 transition-transform group-hover:translate-x-1">
                →
              </span>
            </div>
            <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              多人模式
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              WebSocket 实时联机对战，最多 4 人同屏竞技与实时排行榜。
            </p>
            <div className="mt-4 h-1 w-12 rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all duration-300 group-hover:w-full" />
          </button>
        </div>

        {/* Bottom feature pills */}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono-tech" style={{ color: 'var(--text-muted)' }}>
          <span className="rounded-full border border-cyan-500/20 bg-cyan-500/5 px-3 py-1">
            GLSL HOLO-DECK
          </span>
          <span className="rounded-full border border-emerald-500/20 bg-emerald-500/5 px-3 py-1">
            CYBER-MECHA VIPER
          </span>
          <span className="rounded-full border border-sky-500/20 bg-sky-500/5 px-3 py-1">
            3D SPATIAL AUDIO
          </span>
        </div>
      </div>
    </div>
  );
};

const MultiplayerLoginPage = () => {
  const [roomID, setRoomID] = useState('test-room');
  const [playerID, setPlayerID] = useState('player1');
  const [playerName, setPlayerName] = useState('玩家1');
  const [isLoading, setIsLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const navigate = useNavigate();
  const { connected, error: storeError, connect } = useGameStore();

  const handleJoin = async () => {
    if (!roomID || !playerID || !playerName) {
      setLocalError('请填写完整的房间和玩家信息。');
      return;
    }

    setIsLoading(true);
    setLocalError(null);

    try {
      await connect(roomID, playerID, playerName);
      navigate('/game');
    } catch (err) {
      console.error('连接过程发生错误:', err);
      setLocalError('连接游戏服务器失败，请检查网络后重试。');
    } finally {
      setIsLoading(false);
    }
  };

  const displayError = localError || storeError;

  return (
    <div className="cyber-bg relative flex min-h-screen items-center justify-center px-4 py-10">
      <div className="cyber-panel hud-brackets w-full max-w-md rounded-3xl p-8">
        <div className="mb-5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="cyber-btn-ghost rounded-lg px-3 py-1.5 text-xs font-medium"
          >
            ← 返回大厅
          </button>
          <span className="font-mono-tech flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{
                backgroundColor: connected ? 'var(--accent-primary)' : 'var(--accent-red)',
                boxShadow: connected
                  ? '0 0 10px var(--accent-primary)'
                  : '0 0 10px var(--accent-red)',
              }}
            />
            {connected ? 'SERVER ONLINE' : 'OFFLINE'}
          </span>
        </div>

        <h1 className="font-display text-glow-cyan bg-gradient-to-r from-emerald-300 to-cyan-300 bg-clip-text text-center text-3xl font-bold text-transparent">
          NEON SNAKE 3D
        </h1>
        <p className="mb-6 mt-1 text-center text-xs font-mono-tech uppercase tracking-[0.25em]" style={{ color: 'var(--text-muted)' }}>
          多人联机接入终端
        </p>

        {displayError && (
          <div
            className="mb-5 rounded-xl border p-3.5"
            style={{
              borderColor: 'var(--accent-red)',
              backgroundColor: 'rgba(255, 59, 107, 0.1)',
            }}
          >
            <div className="flex items-start gap-2.5">
              <svg
                className="mt-0.5 h-5 w-5 flex-shrink-0"
                style={{ color: 'var(--accent-red)' }}
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                  clipRule="evenodd"
                />
              </svg>
              <p className="text-sm" style={{ color: 'var(--accent-red)' }}>
                {displayError}
              </p>
            </div>
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              房间 ID
            </label>
            <input
              type="text"
              value={roomID}
              onChange={(e) => setRoomID(e.target.value)}
              maxLength={64}
              className="cyber-subcard font-mono-tech w-full rounded-xl px-4 py-2.5 text-sm focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
              style={{ color: 'var(--text-primary)' }}
              placeholder="请输入房间 ID"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              玩家 ID
            </label>
            <input
              type="text"
              value={playerID}
              onChange={(e) => setPlayerID(e.target.value)}
              maxLength={64}
              className="cyber-subcard font-mono-tech w-full rounded-xl px-4 py-2.5 text-sm focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
              style={{ color: 'var(--text-primary)' }}
              placeholder="请输入玩家 ID"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              玩家昵称
            </label>
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={32}
              className="cyber-subcard w-full rounded-xl px-4 py-2.5 text-sm focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
              style={{ color: 'var(--text-primary)' }}
              placeholder="请输入玩家昵称"
            />
          </div>

          <button
            onClick={handleJoin}
            disabled={isLoading}
            className="cyber-btn-cyan mt-2 w-full rounded-xl px-4 py-3 font-bold tracking-wider disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoading ? (
              <span className="flex items-center justify-center gap-2">
                <svg
                  className="h-5 w-5 animate-spin"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                正在接入服务器...
              </span>
            ) : (
              '接入全息战场'
            )}
          </button>
        </div>

        <div className="mt-5 text-center">
          <button
            onClick={() => {
              setRoomID('test-room');
              setPlayerID('player1');
              setPlayerName('玩家1');
              setLocalError(null);
            }}
            className="text-xs font-mono-tech underline decoration-cyan-500/50 underline-offset-4 transition-colors hover:text-cyan-300"
            style={{ color: 'var(--accent-cyan)' }}
          >
            填入测试房间参数
          </button>
        </div>
      </div>
    </div>
  );
};

export function App() {
  return (
    <ErrorBoundary>
      <Router>
        <Suspense fallback={<RouteLoading />}>
          <Routes>
            <Route path="/" element={<ModeSelectionPage />} />
            <Route path="/single-player" element={<SinglePlayerGame />} />
            <Route path="/multiplayer" element={<MultiplayerLoginPage />} />
            <Route path="/game" element={<GameUI />} />
            <Route
              path="*"
              element={
                <div className="cyber-bg flex min-h-screen items-center justify-center">
                  <div className="cyber-panel rounded-2xl px-8 py-6 text-center">
                    <p className="font-display text-2xl font-bold text-cyan-400">404</p>
                    <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                      页面未找到
                    </p>
                  </div>
                </div>
              }
            />
          </Routes>
        </Suspense>
      </Router>
    </ErrorBoundary>
  );
}
