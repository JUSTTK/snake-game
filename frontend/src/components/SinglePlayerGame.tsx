import { Icon, IconButton } from './Common/Arcade';
import { GuidePanel } from './Common/GuidePanel';
import { TacticalRadar } from './Game/TacticalRadar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CameraModeSelector } from './Game/CameraModeSelector';
import { CameraMode, ViewMode } from './Game/CameraController';
import { MultiViewBoard } from './Game/MultiViewBoard';
import { SettingsPanel } from './Common/SettingsPanel';
import { AchievementsPanel, AchievementNotification } from './Common/AchievementsPanel';
import { soundManager } from '../services/soundManager';
import { useSettingsStore } from '../store/settingsStore';
import type { Direction, Point, Room } from '../types/game';
import { isTypingTarget } from '../utils/direction';
import { getLivery } from '../utils/livery';
import { RELAY_GOAL, RELAY_STAGE_SIZE, relayStage, ringPoints, type Relay } from '../utils/relay';
import {
  advanceRound,
  createRound,
  directionForKey,
  queueTurn,
  stepDuration,
  type Difficulty,
  type SoloMode,
} from '../utils/singlePlayer';

export type SinglePlayerGameState = 'idle' | 'playing' | 'paused' | 'gameOver';
export type SinglePlayerDirection = Direction;

interface SinglePlayerGameProps {
  width?: number;
  height?: number;
  cellSize?: number;
}

const ROOM_STATES: Record<SinglePlayerGameState, Room['game_state']> = {
  idle: 'WAITING',
  playing: 'PLAYING',
  paused: 'PAUSED',
  gameOver: 'FINISHED',
};

const levels: Record<Difficulty, string> = { standard: '标准', hard: '困难', extreme: '极限' };
const layouts = ['折角双墙', '平行闸门', '交错栏道'];
const modes: Record<SoloMode, string> = { classic: '经典生存', relay: '脉冲接力' };
const losses = {
  obstacle: '撞上障碍',
  boundary: '撞到边界',
  body: '撞到蛇身',
  timeout: '步数耗尽',
  trapped: '无路可走',
};
interface ArenaChoice {
  difficulty: Difficulty;
  variant: number;
  mode: SoloMode;
}
function readArena(): ArenaChoice {
  try {
    const saved = JSON.parse(localStorage.getItem('snakeArena') ?? 'null');
    if (
      saved &&
      Object.keys(levels).includes(saved.difficulty) &&
      Number.isInteger(saved.variant) &&
      layouts[saved.variant]
    ) {
      return {
        difficulty: saved.difficulty,
        variant: saved.variant,
        mode: saved.mode === 'relay' ? 'relay' : 'classic',
      };
    }
  } catch {
    // Storage may be disabled.
  }
  return { difficulty: 'standard', variant: 0, mode: 'classic' };
}

function readHighScore(key = 'snakeHighScore') {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isSafeInteger(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function RelayProgress({ relay }: { relay: Relay }) {
  const { cores, steps, budget, charged, streak, ring } = relay;
  return (
    <section className="relay-progress" aria-label="接力进度" data-urgent={steps <= 5}>
      <div className="relay-count">
        <span>第 {relayStage(cores)} 阶段</span>
        <strong>剩余 {steps} 步</strong>
      </div>
      <div className="relay-track"><i style={{ width: `${(steps / budget) * 100}%` }} /></div>
      <div className="relay-details">
        <span>核心 <b>{cores} / {RELAY_GOAL}</b></span>
        <span className="ring-score">
          {charged ? `${streak} 连击 +${ringPoints(streak)}` : ring ? `穿环 +${ringPoints(streak + 1)}` : '直取核心'}
        </span>
      </div>
    </section>
  );
}

export const SinglePlayerGame: React.FC<SinglePlayerGameProps> = ({
  width = 20,
  height = 20,
  cellSize = 1.2,
}) => {
  const navigate = useNavigate();
  const [gameState, setGameState] = useState<SinglePlayerGameState>('idle');
  const [startedAt, setStartedAt] = useState(() => new Date());
  const [choice, setChoice] = useState(readArena);
  const [round, setRound] = useState(() =>
    createRound(width, height, getLivery().accent, choice.difficulty, choice.variant, choice.mode)
  );
  const [impact, setImpact] = useState<Point>();
  const { snake, food, obstacles, relay } = round;
  const score = snake.score;
  const won = !food && !round.loss;
  const [savedBest] = useState(() => readHighScore());
  const [relayRecords, setRelayRecords] = useState(() => ({
    standard: readHighScore('snakeRelay:standard'),
    hard: readHighScore('snakeRelay:hard'),
    extreme: readHighScore('snakeRelay:extreme'),
  }));
  const achievementBest = useSettingsStore((s) => s.achievementState.highScore);
  const isRelay = !!relay;
  const highScore = isRelay ? relayRecords[choice.difficulty] : Math.max(savedBest, achievementBest);
  const [viewMode, setViewMode] = useState<ViewMode>('isometric');
  const [cameraMode, setCameraMode] = useState<CameraMode>('comfort');
  const [fps, setFps] = useState(0);

  // Keep timer and input callbacks independent of React rendering frequency.
  const roundRef = useRef(round);
  const turns = useRef<Direction[]>([]);

  const keyBindings = useSettingsStore((s) => s.keyBindings);
  const controlScheme = useSettingsStore((s) => s.controlScheme);
  const theme = useSettingsStore((s) => s.theme);
  const showFps = useSettingsStore((s) => s.showFps);
  const settingsOpen = useSettingsStore((s) => s.settingsPanelOpen);
  const achievementsOpen = useSettingsStore((s) => s.achievementsPanelOpen);
  const [guideOpen, setGuideOpen] = useState(false);
  const panelOpen = settingsOpen || achievementsOpen || guideOpen;
  const setSettingsPanelOpen = useSettingsStore((s) => s.setSettingsPanelOpen);
  const setAchievementsPanelOpen = useSettingsStore((s) => s.setAchievementsPanelOpen);
  const updateAchievementState = useSettingsStore((s) => s.updateAchievementState);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!showFps) return;
    let frames = 0;
    let since = performance.now();
    let animId: number;
    const tick = (time: number) => {
      frames++;
      if (time - since >= 1000) {
        setFps(Math.round((frames * 1000) / (time - since)));
        frames = 0;
        since = time;
      }
      animId = requestAnimationFrame(tick);
    };
    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [showFps]);

  const moveSnake = useCallback(() => {
    const previous = roundRef.current;
    if (!previous.food || !previous.snake.alive) return;
    const direction = turns.current.shift() ?? previous.snake.direction;
    const { round: next, event, impact } = advanceRound(previous, direction, width, height);
    roundRef.current = next;
    setRound(next);
    setImpact(impact);

    if (event === 'ring') {
      soundManager.play('eat_special');
      return;
    }
    if (event === 'move') {
      soundManager.playMoveTick();
      return;
    }
    const stats = useSettingsStore.getState().achievementState;
    if (event === 'blocked') {
      // The rejected turn never became the heading. A buffered second turn
      // could otherwise reverse into the unmoved neck.
      turns.current.length = 0;
      soundManager.play('eat_special');
      updateAchievementState({ shieldUsed: stats.shieldUsed + 1 });
      return;
    }
    if (event === 'lost') {
      soundManager.play('game_over');
      setGameState('gameOver');
      updateAchievementState({
        totalGamesPlayed: stats.totalGamesPlayed + 1,
        totalDeaths: stats.totalDeaths + 1,
        gamesWithoutDeath: 0,
      });
      return;
    }

    soundManager.play(next.loss ? 'game_over' : event === 'NORMAL' && next.food ? 'eat_normal' : 'eat_special');
    if (!next.food) setGameState('gameOver');
    updateAchievementState({
      ...(!next.relay && { highScore: Math.max(stats.highScore, savedBest, next.snake.score) }),
      longestSnake: Math.max(stats.longestSnake, next.snake.body.length),
      totalFoodEaten: stats.totalFoodEaten + 1,
      slowFoodEaten: stats.slowFoodEaten + Number(event === 'SLOW'),
      shrinkFoodEaten: stats.shrinkFoodEaten + Number(event === 'SHRINK'),
      specialFoodEaten: stats.specialFoodEaten + Number(event === 'SPECIAL'),
      ...(!next.food && {
        totalGamesPlayed: stats.totalGamesPlayed + 1,
        totalDeaths: stats.totalDeaths + Number(!!next.loss),
        gamesWithoutDeath: next.loss ? 0 : stats.gamesWithoutDeath + 1,
      }),
    });
  }, [width, height, savedBest, updateAchievementState]);

  const resetRound = useCallback(
    ({ difficulty, variant, mode }: ArenaChoice, preview: boolean) => {
      const initial = createRound(width, height, getLivery().accent, difficulty, variant, mode);
      turns.current.length = 0;
      roundRef.current = initial;
      setRound(initial);
      setImpact(undefined);
      setStartedAt(new Date());
      setGameState(preview ? 'idle' : initial.food ? 'playing' : 'gameOver');
      if (!preview) soundManager.play('game_start');
    },
    [width, height]
  );

  const startGame = useCallback(() => resetRound(choice, false), [choice, resetRound]);
  const locked = gameState === 'playing' || gameState === 'paused';
  const selectArena = (next: ArenaChoice) => {
    if (locked || (
      next.mode === choice.mode && next.difficulty === choice.difficulty && next.variant === choice.variant
    )) return;
    setChoice(next);
    resetRound(next, true);
    try {
      localStorage.setItem('snakeArena', JSON.stringify(next));
    } catch {
      // Local preferences are optional.
    }
  };

  const restartGame = startGame;
  const pauseGame = useCallback(() => {
    setGameState((state) => {
      if (state === 'playing') return 'paused';
      if (state === 'paused') return 'playing';
      return state;
    });
  }, []);

  const handleSwipe = useCallback(
    (direction: SinglePlayerDirection) => {
      if (gameState !== 'playing' || panelOpen) return;
      if (queueTurn(turns.current, roundRef.current.snake.direction, direction)) {
        soundManager.playTurn();
      }
    },
    [gameState, panelOpen]
  );

  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isTypingTarget(event.target)
      )
        return;

      if (event.key === 'Escape') {
        event.preventDefault();
        if (!event.repeat) {
          if (guideOpen) setGuideOpen(false);
          else if (achievementsOpen) setAchievementsPanelOpen(false);
          else setSettingsPanelOpen(!settingsOpen);
        }
        return;
      }
      if (panelOpen) return;
      const key = event.key === ' ' ? 'Space' : event.key;
      const direction = directionForKey(key, controlScheme === 'custom' ? keyBindings : undefined);
      if (direction) {
        event.preventDefault();
        if (!event.repeat) handleSwipe(direction);
      } else if (key.toLowerCase() === keyBindings.pause.toLowerCase()) {
        event.preventDefault();
        if (event.repeat) return;
        if (gameState === 'idle' || gameState === 'gameOver') startGame();
        else pauseGame();
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [
    gameState,
    startGame,
    pauseGame,
    handleSwipe,
    controlScheme,
    keyBindings,
    panelOpen,
    guideOpen,
    achievementsOpen,
    settingsOpen,
    setSettingsPanelOpen,
    setAchievementsPanelOpen,
  ]);

  useEffect(() => {
    if (gameState !== 'playing') return;
    const pause = () => setGameState('paused');
    const handleVisibility = () => {
      if (document.hidden) pause();
    };
    if (panelOpen || document.hidden) {
      pause();
      return;
    }
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [gameState, panelOpen]);

  const moveSnakeRef = useRef(moveSnake);
  moveSnakeRef.current = moveSnake;

  useEffect(() => {
    if (gameState !== 'playing' || panelOpen) return;
    // Self-scheduling timeout lets slow speed transitions take effect smoothly
    // on the next beat without resetting the in-flight tick timer, while a
    // restart (startedAt change) always grants a fresh full first step.
    let timer: number | null = null;
    let cancelled = false;
    const schedule = () => {
      const current = roundRef.current;
      // Allow one glance at a newly spawned target before the next turn.
      // The snake finishes its normal glide, then waits at the core.
      const leg = current.relay;
      const newLeg = leg && leg.cores > 0 && leg.steps === leg.budget && !current.shieldSaved;
      const delay = stepDuration(current) + (newLeg ? 300 : 0);
      timer = window.setTimeout(() => {
        if (cancelled) return;
        moveSnakeRef.current();
        if (!cancelled && roundRef.current.snake.alive && roundRef.current.food) {
          schedule();
        }
      }, delay);
    };
    schedule();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [gameState, panelOpen, startedAt]);

  useEffect(() => {
    soundManager.initialize();
  }, []);

  useEffect(() => {
    soundManager.setBackgroundMusicActive(gameState === 'playing');
    return () => soundManager.setBackgroundMusicActive(false);
  }, [gameState]);

  useEffect(() => {
    const key = isRelay ? `snakeRelay:${choice.difficulty}` : 'snakeHighScore';
    const best = Math.max(score, highScore);
    if (isRelay && best <= highScore) return;
    if (isRelay) setRelayRecords((records) => ({ ...records, [choice.difficulty]: best }));
    if (best <= readHighScore(key)) return;
    try {
      localStorage.setItem(key, String(best));
    } catch {
      // The in-memory record still works if storage is unavailable.
    }
  }, [highScore, score, isRelay, choice.difficulty]);

  // Keep the food list stable between pickups, so the board can skip its
  // collection effect on ordinary movement ticks.
  const foods = useMemo(() => (food ? [food] : []), [food]);
  const tickInterval = stepDuration(round);
  const pulseRing = relay?.ring;
  const room = useMemo<Room>(
    () => ({
      id: 'single-player-room',
      name: '单机模式',
      game_state: ROOM_STATES[gameState],
      players: [impact ? { ...snake, obstacle_hit: impact } : snake],
      obstacles,
      foods,
      pulseRing,
      tick_interval: tickInterval,
      map_size: { x: width, y: height },
      created_at: startedAt.toISOString(),
      updated_at: new Date().toISOString(),
    }),
    [width, height, snake, foods, pulseRing, tickInterval, obstacles, impact, gameState, startedAt]
  );

  const playing = gameState === 'playing';
  const paused = gameState === 'paused';
  const over = gameState === 'gameOver';
  const status = {
    idle: '待机就绪',
    playing: '作战中',
    paused: '已暂停',
    gameOver: won ? (relay ? '接力通关' : '全场通关') : '本局结束',
  }[gameState];
  const movement =
    controlScheme === 'custom'
      ? [keyBindings.up, keyBindings.left, keyBindings.down, keyBindings.right].join(' ')
      : 'WASD / ↑↓←→';
  const stageUp = relay && relay.cores > 0 && relay.cores % RELAY_STAGE_SIZE === 0;
  const showStage = stageUp && relay && relay.steps > relay.budget - 5;
  const viewportOverlay = playing ? (
    relay && (relay.charged || showStage) && (
      <div className="relay-flash" key={`${relay.cores}-${relay.rings}`}>
        {relay.charged
          ? `穿环 +${ringPoints(relay.streak)} · ${relay.streak} 连击`
          : `第 ${relayStage(relay.cores)} 阶段 · 加速`}
      </div>
    )
  ) : (
    <div className="deploy">
      {relay && !over && !paused && (
        <div className="relay-intro">
          每段限步，吃满 {RELAY_GOAL} 个核心通关
          <small>穿环连击 +3 / 6 / 9 · 每 {RELAY_STAGE_SIZE} 个核心提速</small>
        </div>
      )}
      {over && (
        <div className="result">
          {round.loss ? losses[round.loss] : status} <b>{score} 分</b>
          {relay && (
            <small>核心 {relay.cores}/{RELAY_GOAL} · 穿环 {relay.rings} 次 · 最高 {relay.bestStreak} 连击</small>
          )}
        </div>
      )}
      <button className="mode primary" onClick={paused ? pauseGame : startGame}>
        <Icon name="play" />
        {paused ? '恢复作战' : over ? '再来一局' : relay ? '开始接力' : '启动引擎 · 开始游戏'}
        <kbd>{keyBindings.pause === 'Space' ? 'SPACE' : keyBindings.pause}</kbd>
      </button>
    </div>
  );

  return (
    <main className="arena" style={{ '--hot': getLivery().accent } as React.CSSProperties}>
      <SettingsPanel />
      <AchievementsPanel />
      <AchievementNotification />
      <header className="arena-top">
        <IconButton icon="back" label="返回大厅" onClick={() => navigate('/')} />
        <h1>NEON SNAKE 3D</h1>
        {!!obstacles.length && !locked ? (
          <div className="solo-modes" role="group" aria-label="单机玩法">
            {(Object.keys(modes) as SoloMode[]).map((mode) => (
              <button
                key={mode}
                aria-pressed={mode === choice.mode}
                onClick={() => selectArena({ ...choice, mode })}
              >
                {modes[mode]}
              </button>
            ))}
          </div>
        ) : (
          <span className="game-label solo-label">
            {relay ? '脉冲接力' : '经典生存'}
            <span className="solo-difficulty"> · {levels[choice.difficulty]}</span>
            {relay && <span className="mobile-stage"> · 第 {relayStage(relay.cores)} 阶段</span>}
          </span>
        )}
        <div className="arena-actions">
          {showFps && <span>{fps} FPS</span>}
          {playing && <IconButton icon="pause" label="暂停作战" onClick={pauseGame} />}
          {gameState !== 'idle' && <IconButton icon="reset" label="重新部署" onClick={restartGame} />}
          <IconButton icon="trophy" label="成就" onClick={() => setAchievementsPanelOpen(true)} />
          <IconButton icon="settings" label="设置" onClick={() => setSettingsPanelOpen(true)} />
        </div>
      </header>
      <div className="arena-layout">
        <MultiViewBoard
          room={room}
          cellSize={cellSize}
          selectedView={viewMode}
          cameraMode={cameraMode}
          onSelectView={setViewMode}
          focusSnakeId={snake.id}
          overlay={viewportOverlay}
          shieldSaved={round.shieldSaved}
          onSwipe={handleSwipe}
        />
        <aside className="instruments">
          <section className="telemetry">
            <div className="live-state">
              <span>{status}</span>
              <small>长度 {snake.body.length}</small>
            </div>
            <div className="scores">
              <div>
                <span>当前分数</span>
                <strong>{score}</strong>
              </div>
              <div>
                <span>{relay ? `${levels[choice.difficulty]}纪录` : '历史最高'}</span>
                <strong>{highScore}</strong>
              </div>
            </div>
          </section>
          {(snake.shielded || snake.slowed) && (
            <div className="buffs">
              {snake.shielded && <span>护盾 · {snake.shieldTimer} 步</span>}
              {snake.slowed && <span>减速 · {snake.slowTimer} 步</span>}
            </div>
          )}
          <section className="map-display">
            <div className="radar-label">
              <Icon name="radar" size={18} /> 战术雷达
              {!!obstacles.length && <small className="barrier-key">障碍 {obstacles.length} 格</small>}
            </div>
            <TacticalRadar room={room} focusSnakeId={snake.id} />
          </section>
          {relay && locked ? <RelayProgress relay={relay} /> : !!obstacles.length && (
            <section className="layout-settings" aria-label="竞技场布局">
              <button
                className="swap-layout"
                aria-label="更换布局"
                disabled={locked}
                title={locked ? '本局结束后可更换布局' : '更换布局'}
                onClick={() =>
                  selectArena({ ...choice, variant: (choice.variant + 1) % layouts.length })
                }
              >
                <span>{layouts[choice.variant]}</span>
                {!locked && <Icon name="reset" size={15} />}
              </button>
              <div className="difficulty" role="group" aria-label="障碍难度">
                {(Object.keys(levels) as Difficulty[]).map((level) => (
                  <button
                    key={level}
                    disabled={locked}
                    aria-pressed={choice.difficulty === level}
                    onClick={() => selectArena({ ...choice, difficulty: level })}
                  >
                    {levels[level]}
                  </button>
                ))}
              </div>
            </section>
          )}
          <CameraModeSelector cameraMode={cameraMode} onChange={setCameraMode} />
          <div className="key-guide">
            <span>
              转向<kbd>{movement}</kbd>
            </span>
            <span>
              暂停 / 继续<kbd>{keyBindings.pause === 'Space' ? 'SPACE' : keyBindings.pause}</kbd>
            </span>
            <span>
              触屏<kbd>滑动转向</kbd>
            </span>
          </div>
        </aside>
      </div>
      <footer className="core-guide">
        <GuidePanel guideOpen={guideOpen} setGuideOpen={setGuideOpen} />
        {[
          ['普通', '+1', '#ff587a'],
          ['量子', '+5', '#ffdc52'],
          ['减速', '+2', '#63d8ff'],
          ['护盾', '+3', '#ff9f34'],
          ['缩短', '+2', '#cc9aff'],
        ].map(([type, points, color]) => (
          <div key={type}>
            <i style={{ color }} />
            {type} <b>{points}</b>
          </div>
        ))}
      </footer>
    </main>
  );
};
