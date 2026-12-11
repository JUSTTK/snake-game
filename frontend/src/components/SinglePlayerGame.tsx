import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SinglePlayerControlPanel } from './Common/SinglePlayerControlPanel';
import { SinglePlayerScoreBoard } from './Common/SinglePlayerScoreBoard';
import { CameraModeSelector } from './Game/CameraModeSelector';
import { CameraMode, ViewMode } from './Game/CameraController';
import { MultiViewBoard } from './Game/MultiViewBoard';
import { SettingsPanel } from './Common/SettingsPanel';
import { GuidePanel } from './Common/GuidePanel';
import { AchievementsPanel, AchievementNotification } from './Common/AchievementsPanel';
import { soundManager } from '../services/soundManager';
import { useSettingsStore } from '../store/settingsStore';
import { Food, FoodType, Room, Snake, FOOD_CONFIG } from '../types/game';
import { isReverseDirection, isTypingTarget } from '../utils/direction';

export type SinglePlayerGameState = 'idle' | 'playing' | 'paused' | 'gameOver';
export type SinglePlayerDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

interface Point {
  x: number;
  y: number;
}

interface SinglePlayerGameProps {
  width?: number;
  height?: number;
  cellSize?: number;
}

const BASE_SPEED = 150;
const SLOW_SPEED = 250;
const SHIELD_DURATION = 30;
const SLOW_DURATION = 25;

const createInitialSnake = (): Snake => ({
  body: [{ x: 10, y: 10 }],
  direction: 'RIGHT',
  color: '#00f5a0',
  score: 0,
  alive: true,
  name: '玩家',
  id: 'single-player',
  shielded: false,
  shieldTimer: 0,
  slowed: false,
  slowTimer: 0,
});

const createBoardRoom = (
  width: number,
  height: number,
  snake: Snake,
  food: Food
): Room => ({
  id: 'single-player-room',
  name: '单机模式',
  game_state: 'PLAYING',
  players: [snake],
  foods: [food],
  map_size: { x: width, y: height },
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
});

const pickFoodType = (snakeLength: number): FoodType => {
  const table: { type: FoodType; weight: number; minLen: number }[] = [
    { type: 'NORMAL', weight: 55, minLen: 0 },
    { type: 'SPECIAL', weight: 10, minLen: 0 },
    { type: 'SLOW', weight: 12, minLen: 4 },
    { type: 'SHIELD', weight: 10, minLen: 5 },
    { type: 'SHRINK', weight: 13, minLen: 6 },
  ];

  const eligible = table.filter((e) => snakeLength >= e.minLen);
  const totalWeight = eligible.reduce((sum, e) => sum + e.weight, 0);
  let roll = Math.random() * totalWeight;

  for (const entry of eligible) {
    roll -= entry.weight;
    if (roll <= 0) {
      return entry.type;
    }
  }
  return 'NORMAL';
};

const keyBindingToDirection = (key: string, keyBindings: { up: string; down: string; left: string; right: string }): SinglePlayerDirection | null => {
  const k = key.toLowerCase();
  if (key === keyBindings.up || k === keyBindings.up.toLowerCase()) return 'UP';
  if (key === keyBindings.down || k === keyBindings.down.toLowerCase()) return 'DOWN';
  if (key === keyBindings.left || k === keyBindings.left.toLowerCase()) return 'LEFT';
  if (key === keyBindings.right || k === keyBindings.right.toLowerCase()) return 'RIGHT';
  return null;
};

export const SinglePlayerGame: React.FC<SinglePlayerGameProps> = ({
  width = 20,
  height = 20,
  cellSize = 1.2,
}) => {
  const navigate = useNavigate();
  const [gameState, setGameState] = useState<SinglePlayerGameState>('idle');
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [snake, setSnake] = useState<Snake>(createInitialSnake);
  // Refs mirror the state so the game loop can compute the next state
  // synchronously. This keeps side effects (sound/achievements/nested setState)
  // OUT of state updaters — React StrictMode double-invokes updater functions,
  // which would otherwise double-fire every side effect.
  const snakeRef = useRef<Snake>(createInitialSnake());
  const scoreRef = useRef(0);
  const highScoreRef = useRef(0);
  const [food, setFood] = useState<Food>({
    pos: { x: 15, y: 10 },
    type: 'NORMAL',
  });
  const foodRef = useRef<Food>({
    pos: { x: 15, y: 10 },
    type: 'NORMAL',
  });
  const [viewMode, setViewMode] = useState<ViewMode>('isometric');
  const [cameraMode, setCameraMode] = useState<CameraMode>('comfort');
  const [fps, setFps] = useState(0);

  const gameLoopRef = useRef<number | null>(null);
  const directionRef = useRef<SinglePlayerDirection>('RIGHT');
  const queuedDirectionRef = useRef<SinglePlayerDirection>('RIGHT');
  const fpsFrameRef = useRef<number>(0);
  const fpsTimeRef = useRef<number>(0);

  const keyBindings = useSettingsStore((s) => s.keyBindings);
  const theme = useSettingsStore((s) => s.theme);
  const showFps = useSettingsStore((s) => s.showFps);
  const setSettingsPanelOpen = useSettingsStore((s) => s.setSettingsPanelOpen);
  const setAchievementsPanelOpen = useSettingsStore((s) => s.setAchievementsPanelOpen);
  const updateAchievementState = useSettingsStore((s) => s.updateAchievementState);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!showFps) return;
    let animId: number;
    const tick = (time: number) => {
      fpsFrameRef.current++;
      if (time - fpsTimeRef.current >= 1000) {
        setFps(fpsFrameRef.current);
        fpsFrameRef.current = 0;
        fpsTimeRef.current = time;
      }
      animId = requestAnimationFrame(tick);
    };
    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [showFps]);

  const generateFood = useCallback(
    (occupiedBody: Point[], snakeLength: number): Food => {
      let nextPos: Point;
      const snakeHead = occupiedBody[0];

      for (let attempt = 0; attempt < 50; attempt++) {
        nextPos = {
          x: Math.floor(Math.random() * width),
          y: Math.floor(Math.random() * height),
        };

        if (occupiedBody.some((s) => s.x === nextPos.x && s.y === nextPos.y)) {
          continue;
        }

        if (attempt < 40 && snakeHead) {
          const dx = nextPos.x - snakeHead.x;
          const dy = nextPos.y - snakeHead.y;
          if (dx * dx + dy * dy < 9) {
            continue;
          }
        }

        return {
          pos: nextPos!,
          type: pickFoodType(snakeLength),
        };
      }

      return {
        pos: {
          x: Math.floor(Math.random() * width),
          y: Math.floor(Math.random() * height),
        },
        type: 'NORMAL',
      };
    },
    [height, width]
  );

  const moveSnake = useCallback(() => {
    const prevSnake = snakeRef.current;
    const activeDirection = queuedDirectionRef.current;
    directionRef.current = activeDirection;
    const head = { ...prevSnake.body[0] };

    switch (activeDirection) {
      case 'UP':
        head.y -= 1;
        break;
      case 'DOWN':
        head.y += 1;
        break;
      case 'LEFT':
        head.x -= 1;
        break;
      case 'RIGHT':
        head.x += 1;
        break;
    }

    const currentFood = foodRef.current;
    const willGrow = head.x === currentFood.pos.x && head.y === currentFood.pos.y;
    const collisionSegments = willGrow ? prevSnake.body : prevSnake.body.slice(0, -1);

    const outOfBounds = head.x < 0 || head.x >= width || head.y < 0 || head.y >= height;
    const hitBody = collisionSegments.some((segment) => segment.x === head.x && segment.y === head.y);

    if (outOfBounds || hitBody) {
      if (prevSnake.shielded) {
        const nextSnake: Snake = {
          ...prevSnake,
          direction: activeDirection,
          shielded: false,
          shieldTimer: 0,
        };
        snakeRef.current = nextSnake;
        setSnake(nextSnake);
        soundManager.play('eat_special');
        updateAchievementState({ shieldUsed: (useSettingsStore.getState().achievementState.shieldUsed ?? 0) + 1 });
        return;
      }
      soundManager.play('game_over');
      setGameState('gameOver');
      const achState = useSettingsStore.getState().achievementState;
      updateAchievementState({
        totalGamesPlayed: achState.totalGamesPlayed + 1,
        totalDeaths: achState.totalDeaths + 1,
        gamesWithoutDeath: 0,
      });
      return;
    }

    const nextBody = [head, ...prevSnake.body];
    const nextSnake: Snake = {
      ...prevSnake,
      direction: activeDirection,
      body: nextBody,
    };

    if (willGrow) {
      const isSpecial = currentFood.type !== 'NORMAL';
      soundManager.play(isSpecial ? 'eat_special' : 'eat_normal');

      const config = FOOD_CONFIG[currentFood.type];
      const nextScore = scoreRef.current + config.score;
      scoreRef.current = nextScore;
      setScore(nextScore);

      const newHigh = Math.max(highScoreRef.current, nextScore);
      highScoreRef.current = newHigh;
      setHighScore(newHigh);
      updateAchievementState({ highScore: newHigh });

      const achState = useSettingsStore.getState().achievementState;
      const foodUpdate: Record<string, number> = { totalFoodEaten: achState.totalFoodEaten + 1 };

      switch (currentFood.type) {
        case 'SHIELD':
          nextSnake.shielded = true;
          nextSnake.shieldTimer = SHIELD_DURATION;
          break;
        case 'SLOW':
          nextSnake.slowed = true;
          nextSnake.slowTimer = SLOW_DURATION;
          foodUpdate.slowFoodEaten = achState.slowFoodEaten + 1;
          break;
        case 'SHRINK':
          if (nextSnake.body.length > 3) {
            const removeCount = Math.max(1, Math.floor(nextSnake.body.length / 3));
            const minLen = 3;
            const actualRemove = Math.min(removeCount, nextSnake.body.length - minLen);
            if (actualRemove > 0) {
              nextSnake.body = nextSnake.body.slice(0, nextSnake.body.length - actualRemove);
            }
          }
          foodUpdate.shrinkFoodEaten = achState.shrinkFoodEaten + 1;
          break;
        case 'SPECIAL':
          foodUpdate.specialFoodEaten = achState.specialFoodEaten + 1;
          break;
      }

      updateAchievementState(foodUpdate);

      const newBodyLen = nextSnake.body.length;
      const achState2 = useSettingsStore.getState().achievementState;
      if (newBodyLen > achState2.longestSnake) {
        updateAchievementState({ longestSnake: newBodyLen });
      }

      const nextFood = generateFood(nextBody, nextSnake.body.length);
      foodRef.current = nextFood;
      setFood(nextFood);
    } else {
      soundManager.playMoveTick();
      nextSnake.body.pop();
    }

    if ((nextSnake.shieldTimer ?? 0) > 0) {
      nextSnake.shieldTimer = (nextSnake.shieldTimer ?? 0) - 1;
      if (nextSnake.shieldTimer <= 0) {
        nextSnake.shielded = false;
      }
    }
    if ((nextSnake.slowTimer ?? 0) > 0) {
      nextSnake.slowTimer = (nextSnake.slowTimer ?? 0) - 1;
      if (nextSnake.slowTimer <= 0) {
        nextSnake.slowed = false;
      }
    }

    snakeRef.current = nextSnake;
    setSnake(nextSnake);
  }, [generateFood, height, width, updateAchievementState]);

  const startGame = useCallback(() => {
    const initialSnake = createInitialSnake();
    const initialFood: Food = { pos: { x: 15, y: 10 }, type: 'NORMAL' };
    snakeRef.current = initialSnake;
    foodRef.current = initialFood;
    scoreRef.current = 0;
    setGameState('playing');
    setScore(0);
    setSnake(initialSnake);
    directionRef.current = 'RIGHT';
    queuedDirectionRef.current = 'RIGHT';
    setFood(initialFood);
    soundManager.play('game_start');
  }, []);

  const pauseGame = useCallback(() => {
    setGameState((prevState) => {
      if (prevState === 'playing') {
        return 'paused';
      }
      if (prevState === 'paused') {
        return 'playing';
      }
      return prevState;
    });
  }, []);

  const restartGame = useCallback(() => {
    startGame();
  }, [startGame]);

  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) {
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        setSettingsPanelOpen(true);
        return;
      }

      const nextDirection = keyBindingToDirection(event.key, keyBindings);
      if (nextDirection) {
        event.preventDefault();

        if (gameState !== 'playing' || event.repeat) {
          return;
        }

        const currentDirection = directionRef.current;
        const queuedDirection = queuedDirectionRef.current;
        if (
          !isReverseDirection(currentDirection, nextDirection) &&
          !isReverseDirection(queuedDirection, nextDirection)
        ) {
          queuedDirectionRef.current = nextDirection;
          soundManager.playTurn();
        }
        return;
      }

      if (event.key === keyBindings.pause || event.code === 'Space') {
        event.preventDefault();
        if (!event.repeat) {
          pauseGame();
        }
      }
    };

    window.addEventListener('keydown', handleKeyPress, { passive: false });
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [gameState, pauseGame, keyBindings, setSettingsPanelOpen]);

  useEffect(() => {
    if (gameLoopRef.current !== null) {
      window.clearInterval(gameLoopRef.current);
      gameLoopRef.current = null;
    }

    if (gameState === 'playing') {
      const speed = snake.slowed ? SLOW_SPEED : BASE_SPEED;
      gameLoopRef.current = window.setInterval(moveSnake, speed);
    }

    return () => {
      if (gameLoopRef.current !== null) {
        window.clearInterval(gameLoopRef.current);
        gameLoopRef.current = null;
      }
    };
  }, [gameState, moveSnake, snake.slowed]);

  useEffect(() => {
    const savedHighScore = localStorage.getItem('snakeHighScore');
    if (savedHighScore) {
      const parsed = parseInt(savedHighScore, 10);
      highScoreRef.current = parsed;
      setHighScore(parsed);
    }
  }, []);

  useEffect(() => {
    soundManager.initialize();
  }, []);

  useEffect(() => {
    soundManager.setBackgroundMusicActive(gameState === 'playing');
    return () => soundManager.setBackgroundMusicActive(false);
  }, [gameState]);

  useEffect(() => {
    localStorage.setItem('snakeHighScore', highScore.toString());
  }, [highScore]);

  const room = useMemo(
    () => createBoardRoom(width, height, { ...snake, score }, food),
    [width, height, snake, score, food]
  );

  const viewportOverlay =
    gameState !== 'playing' ? (
      <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-slate-950/45 backdrop-blur-[3px]">
        <div className="cyber-panel hud-brackets pointer-events-auto mx-4 w-full max-w-sm rounded-2xl p-6 text-center">
          {gameState === 'idle' && (
            <>
              <p className="font-mono-tech text-[11px] uppercase tracking-[0.28em] text-cyan-400">
                SYSTEM READY
              </p>
              <h3 className="font-display text-glow-cyan mt-1 text-2xl font-bold text-white">
                全息竞技场就绪
              </h3>
              <p className="mt-2 text-xs text-slate-300">
                使用 WASD 或方向键操控赛博机甲蛇吞噬能量核心，按空格键随时暂停。
              </p>
              <button
                type="button"
                onClick={startGame}
                className="cyber-btn-primary mt-5 w-full rounded-xl py-3 text-sm font-bold tracking-wider"
              >
                启动引擎 · 开始作战
              </button>
            </>
          )}

          {gameState === 'paused' && (
            <>
              <p className="font-mono-tech text-[11px] uppercase tracking-[0.28em] text-amber-400">
                SYSTEM PAUSED
              </p>
              <h3 className="font-display mt-1 text-2xl font-bold text-white">作战已暂停</h3>
              <div className="mt-5 flex gap-2.5">
                <button
                  type="button"
                  onClick={pauseGame}
                  className="cyber-btn-primary flex-1 rounded-xl py-2.5 text-sm font-bold"
                >
                  继续作战
                </button>
                <button
                  type="button"
                  onClick={restartGame}
                  className="cyber-btn-ghost flex-1 rounded-xl py-2.5 text-sm font-semibold"
                >
                  重新开始
                </button>
              </div>
            </>
          )}

          {gameState === 'gameOver' && (
            <>
              <p className="font-mono-tech text-[11px] uppercase tracking-[0.28em] text-rose-400">
                SIGNAL TERMINATED
              </p>
              <h3 className="font-display mt-1 text-2xl font-bold text-white">本局结束</h3>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 py-2.5">
                  <p className="text-[11px] text-slate-300">最终得分</p>
                  <p className="font-mono-tech text-xl font-bold text-emerald-300">{score}</p>
                </div>
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 py-2.5">
                  <p className="text-[11px] text-slate-300">历史最高</p>
                  <p className="font-mono-tech text-xl font-bold text-amber-300">{highScore}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={restartGame}
                className="cyber-btn-primary mt-5 w-full rounded-xl py-3 text-sm font-bold tracking-wider"
              >
                重新部署 · 再来一局
              </button>
            </>
          )}
        </div>
      </div>
    ) : null;

  return (
    <div className="cyber-bg min-h-screen px-3 py-3 sm:px-5 sm:py-4" style={{ color: 'var(--text-primary)' }}>
      <SettingsPanel />
      <AchievementsPanel />
      <AchievementNotification />

      <div className="mx-auto flex w-full max-w-[1840px] flex-col gap-4">
        {/* Compact Tactical Top Bar */}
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
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-glow-cyan bg-gradient-to-r from-emerald-300 to-cyan-300 bg-clip-text text-lg font-extrabold tracking-wider text-transparent sm:text-xl">
                    NEON SNAKE 3D
                  </h1>
                  <span className="font-mono-tech hidden rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold tracking-widest text-emerald-300 sm:inline-block">
                    SOLO ARENA
                  </span>
                </div>
                <p className="hidden text-xs md:block" style={{ color: 'var(--text-muted)' }}>
                  全息三视角机甲竞技场 · 支持紧跟/舒适双镜头与实时雷达
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {showFps && (
                <span className="font-mono-tech rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                  {fps} FPS
                </span>
              )}
              <button
                onClick={() => setAchievementsPanelOpen(true)}
                className="cyber-btn-ghost rounded-xl px-3 py-1.5 text-xs font-semibold sm:text-sm"
              >
                🏆 成就
              </button>
              <button
                onClick={() => setSettingsPanelOpen(true)}
                className="cyber-btn-ghost rounded-xl px-3 py-1.5 text-xs font-semibold sm:text-sm"
              >
                ⚙️ 设置
              </button>
            </div>
          </div>
        </header>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <MultiViewBoard
            room={room}
            cellSize={cellSize}
            selectedView={viewMode}
            cameraMode={cameraMode}
            onSelectView={setViewMode}
            focusSnakeId={snake.id}
            overlay={viewportOverlay}
          />

          <aside className="cyber-panel hud-brackets flex flex-col gap-3.5 rounded-2xl p-4">
            <SinglePlayerScoreBoard score={score} highScore={highScore} />

            {(snake.shielded || snake.slowed) && (
              <div className="flex flex-col gap-2">
                {snake.shielded && (
                  <div className="font-mono-tech flex items-center justify-between rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300">
                    <span>🛡️ AEGIS 护盾生效</span>
                    <span>{snake.shieldTimer} STEP</span>
                  </div>
                )}
                {snake.slowed && (
                  <div className="font-mono-tech flex items-center justify-between rounded-xl border border-sky-400/50 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-300">
                    <span>❄️ CRYO 减速力场</span>
                    <span>{snake.slowTimer} STEP</span>
                  </div>
                )}
              </div>
            )}

            <SinglePlayerControlPanel
              gameState={gameState}
              onStart={startGame}
              onPause={pauseGame}
              onRestart={restartGame}
            />

            <CameraModeSelector cameraMode={cameraMode} onChange={setCameraMode} />

            <GuidePanel />

            <div className="cyber-subcard rounded-2xl p-3.5 text-xs">
              <div className="mb-2 flex items-center justify-between">
                <p className="font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                  能量核心图鉴
                </p>
                <span className="font-mono-tech text-[10px] text-cyan-400/80">CORES</span>
              </div>
              <div className="space-y-1.5">
                <p className="flex items-center justify-between" style={{ color: 'var(--text-secondary)' }}>
                  <span><span className="text-rose-400">●</span> 等离子核心</span>
                  <span className="font-mono-tech text-rose-300">+1 分</span>
                </p>
                <p className="flex items-center justify-between" style={{ color: 'var(--text-secondary)' }}>
                  <span><span className="text-amber-300">◆</span> 量子超晶</span>
                  <span className="font-mono-tech text-amber-300">+5 分</span>
                </p>
                <p className="flex items-center justify-between" style={{ color: 'var(--text-secondary)' }}>
                  <span><span className="text-sky-400">⬡</span> 低温减速核</span>
                  <span className="font-mono-tech text-sky-300">减速 +2</span>
                </p>
                <p className="flex items-center justify-between" style={{ color: 'var(--text-secondary)' }}>
                  <span><span className="text-amber-400">⬠</span> 宙斯盾矩阵</span>
                  <span className="font-mono-tech text-amber-300">免死 +3</span>
                </p>
                <p className="flex items-center justify-between" style={{ color: 'var(--text-secondary)' }}>
                  <span><span className="text-purple-400">▲</span> 奇点坍缩核</span>
                  <span className="font-mono-tech text-purple-300">缩短 +2</span>
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
