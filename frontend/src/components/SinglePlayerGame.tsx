import { Icon, IconButton } from './Common/Arcade';
import { GuidePanel } from './Common/GuidePanel';
import { SoloDebrief } from './Game/SoloDebrief';
import { RadarDock } from './Game/TacticalRadar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CameraMode, ViewMode } from './Game/CameraController';
import { MultiViewBoard } from './Game/MultiViewBoard';
import { SettingsPanel } from './Common/SettingsPanel';
import { AchievementsPanel, AchievementNotification } from './Common/AchievementsPanel';
import { soundManager } from '../services/soundManager';
import { useSettingsStore } from '../store/settingsStore';
import { FOOD_CONFIG, FOOD_MARKER_COLOR, type Direction, type Point, type Room } from '../types/game';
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
  type Round,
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
function runRecord(initial: Round, width: number, height: number, best: number) {
  const visits = new Uint32Array(width * height);
  const head = initial.snake.body[0];
  visits[head.y * width + head.x] = 1;
  return {
    best, visits, longest: initial.snake.body.length,
    history: [initial], lastDirection: initial.snake.direction,
  };
}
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
  const { steps, budget } = relay;
  return (
    <section className="relay-progress" aria-label="接力进度" data-urgent={steps <= 5}>
      <div className="relay-count"><span>剩余 </span><strong>{steps}</strong> 步</div>
      <div className="relay-track" aria-hidden>
        {Array.from({ length: budget }, (_, i) => <i key={i} data-full={i < steps} />)}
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
  const location = useLocation();
  const [choice, setChoice] = useState(() => {
    const saved = readArena();
    const mode = new URLSearchParams(location.search).get('mode');
    if (mode === 'classic' || mode === 'relay') saved.mode = mode;
    return saved;
  });
  const [feedback, setFeedback] = useState<{ label: string; color: string; id: number }>();
  const notice = useRef(0);
  const [round, setRound] = useState(() =>
    createRound(width, height, getLivery().accent, choice.difficulty, choice.variant, choice.mode)
  );
  const [impact, setImpact] = useState<Point>();
  const { snake, food, obstacles, relay } = round;
  const score = snake.score;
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
  const record = useRef<ReturnType<typeof runRecord> | null>(null);
  if (!record.current) record.current = runRecord(round, width, height, highScore);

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
    const data = record.current!;
    data.lastDirection = direction;
    const head = next.snake.body[0];
    if (head !== previous.snake.body[0]) data.visits[head.y * width + head.x]++;
    data.longest = Math.max(data.longest, next.snake.body.length);
    if (next.snake.alive && next.food) {
      // Each step returns an immutable round. Retain only the last few seconds.
      data.history.push(next);
      if (data.history.length > 32) data.history.shift();
    }

    if (event === 'ring') {
      if (!next.relay) return;
      setFeedback({
        id: ++notice.current, color: '#54ffda',
        label: `穿环 +${ringPoints(next.relay.streak)} · ${next.relay.streak} 连击`,
      });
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

    const stageUp = next.relay && next.food && next.relay.cores % RELAY_STAGE_SIZE === 0;
    setFeedback({
      id: ++notice.current, color: FOOD_MARKER_COLOR[event],
      label: `${FOOD_CONFIG[event].label.replace('食物', '核心')} +${FOOD_CONFIG[event].score}` +
        (stageUp ? ` · 第 ${relayStage(next.relay!.cores)} 阶段加速` : ''),
    });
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
      record.current = runRecord(initial, width, height, highScore);
      setFeedback(undefined);
      setRound(initial);
      setImpact(undefined);
      setStartedAt(new Date());
      setGameState(preview ? 'idle' : initial.food ? 'playing' : 'gameOver');
      if (!preview) soundManager.play('game_start');
    },
    [width, height, highScore]
  );

  const startGame = useCallback(() => resetRound(choice, false), [choice, resetRound]);
  const locked = gameState === 'playing' || gameState === 'paused';
  const selectArena = (next: ArenaChoice) => {
    if (locked || (
      next.mode === choice.mode && next.difficulty === choice.difficulty && next.variant === choice.variant
    )) return;
    setChoice(next);
    if (next.mode !== choice.mode && new URLSearchParams(location.search).has('mode')) {
      navigate('?mode=' + next.mode, { replace: true });
    }
    resetRound(next, true);
    try {
      localStorage.setItem('snakeArena', JSON.stringify(next));
    } catch {
      // Local preferences are optional.
    }
  };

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
        (event.target instanceof Element && event.target.closest('.solo-debrief button, .solo-debrief input')) ||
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
  const idle = gameState === 'idle';
  const data = record.current;
  const movement = controlScheme === 'custom'
    ? [keyBindings.up, keyBindings.left, keyBindings.down, keyBindings.right].join(' ')
    : '方向键 / WASD';
  const pauseKey = keyBindings.pause === 'Space' ? 'SPACE' : keyBindings.pause;
  const exit = () => navigate('/');
  const setup = () => resetRound(choice, true);
  const active = playing || paused;
  const showRing = relay?.ring ? ringPoints(relay.streak + 1) : undefined;
  const urgent = playing && relay && relay.steps <= 5;
  const tools = (
    <>
      <IconButton icon="trophy" label="成就" onClick={() => setAchievementsPanelOpen(true)} />
      <IconButton icon="settings" label="设置" onClick={() => setSettingsPanelOpen(true)} />
    </>
  );
  const guide = <button className="help-link" onClick={() => setGuideOpen(true)}>操作指南</button>;

  return (
    <main className="arena" data-state={gameState} data-mode={choice.mode} data-urgent={!!urgent}
      data-full-map={viewMode === 'top' && cameraMode === 'comfort'}>
      <SettingsPanel />
      <AchievementsPanel />
      <AchievementNotification />
      {guideOpen && <GuidePanel guideOpen setGuideOpen={setGuideOpen} />}
      <MultiViewBoard
        room={room}
        cellSize={cellSize}
        selectedView={viewMode}
        cameraMode={cameraMode}
        onSelectView={setViewMode}
        onChangeCamera={setCameraMode}
        focusSnakeId={snake.id}
        shieldSaved={round.shieldSaved}
        onSwipe={handleSwipe}
        ringBonus={showRing}
        streak={relay?.streak}
      />
      <div className="arena-shade" />
      {idle && (
        <>
          <header className="arena-title">
            <IconButton icon="back" label="返回大厅" onClick={exit} />
            <h1>NEON SNAKE <em>3D</em></h1>
          </header>
          <div className="arena-tools">{tools}</div>
          <section className="launch" aria-label="作战准备">
            {!!obstacles.length && (
              <div className="solo-modes" role="group" aria-label="单机玩法">
                {(Object.keys(modes) as SoloMode[]).map((mode) => (
                  <button key={mode} aria-pressed={mode === choice.mode} onClick={() => selectArena({ ...choice, mode })}>
                    {modes[mode]}
                  </button>
                ))}
              </div>
            )}
            <p className="launch-goal">
              {relay ? '限步收集 12 个核心，连续穿环额外得分' : '避开路障与蛇身，占满所有可通行的格子'}
            </p>
            {!!obstacles.length && (
              <div className="arena-options">
                <button className="swap-layout" aria-label="更换布局" title="更换布局"
                  onClick={() => selectArena({ ...choice, variant: (choice.variant + 1) % layouts.length })}>
                  <Icon name="reset" size={16} />
                  {layouts[choice.variant]} <small>{obstacles.length} 格路障</small>
                </button>
                <div className="difficulty" role="group" aria-label="障碍难度">
                  {(Object.keys(levels) as Difficulty[]).map((level) => (
                    <button key={level} aria-pressed={choice.difficulty === level}
                      onClick={() => selectArena({ ...choice, difficulty: level })}>
                      {levels[level]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button className="launch-go" onClick={startGame}>
              <Icon name="play" size={19} />
              {relay ? '开始接力' : '启动引擎 · 开始游戏'}
              <kbd aria-hidden>{pauseKey}</kbd>
            </button>
            <div className="launch-hint">
              <span className="desktop-hint">{movement} 转向</span>
              <span className="touch-hint">在棋盘上滑动转向</span>
              {guide}
            </div>
          </section>
        </>
      )}

      {active && (
        <>
          <div className="live-title">
            <h1>{modes[choice.mode]}<span>{levels[choice.difficulty]}</span></h1>
            <div className="relay-details">
              {relay ? (
                <>
                  <span>第 {relayStage(relay.cores)} 阶段</span>
                  <b>核心 {relay.cores} / {RELAY_GOAL}</b>
                </>
              ) : <span>{layouts[choice.variant]}</span>}
            </div>
          </div>
          {relay && <RelayProgress relay={relay} />}
          {playing && (
            <div className="arena-tools">
              <IconButton icon="pause" label="暂停作战" onClick={pauseGame} />
            </div>
          )}
          {!!relay?.streak && (
            <div className="combo-readout"><b>×{relay.streak}</b> 连击</div>
          )}
          <div className="arena-buffs">
            {snake.shielded && <span>护盾 · {snake.shieldTimer} 步</span>}
            {snake.slowed && <span className="buff-slow">减速 · {snake.slowTimer} 步</span>}
          </div>
        </>
      )}

      {!over && (
        <div className="scores">
          {feedback && active && (
            <div className="pickup-notice" key={feedback.id} style={{ color: feedback.color }}>{feedback.label}</div>
          )}
          {active && <div className="live-score"><strong key={score}>{score}</strong> 得分 <span>长度 {snake.body.length}</span></div>}
          <div className="record-score">
            <Icon name="trophy" size={15} />
            <span>{relay ? `${levels[choice.difficulty]}纪录` : '历史最高'}</span>
            <strong>{highScore}</strong>
          </div>
        </div>
      )}
      {showFps && <small className="arena-fps">{fps} FPS</small>}
      <RadarDock room={room} focusSnakeId={snake.id} disabled={paused || over} />
      {paused && (
        <div className="hold-screen">
          <section className="hold-card" aria-label="暂停菜单">
            <h2>已暂停</h2>
            <p>{layouts[choice.variant]} · 长度 {snake.body.length} · {score} 分</p>
            <button className="launch-go" onClick={pauseGame}>
              <Icon name="play" /> 恢复作战 <kbd aria-hidden>{pauseKey}</kbd>
            </button>
            <div className="hold-actions">
              <button onClick={startGame}><Icon name="reset" size={16} />重新部署</button>
              <button onClick={setup}>调整配置</button>
              <button onClick={exit}>返回大厅</button>
            </div>
            <div className="hold-tools">{guide}{tools}</div>
          </section>
        </div>
      )}
      {over && (
        <SoloDebrief
          round={round} width={width} height={height}
          history={data.history} best={data.best} visits={data.visits}
          longest={data.longest} lastDirection={data.lastDirection}
          onSetup={setup} onRestart={startGame} onExit={exit}
        />
      )}
    </main>
  );
};
