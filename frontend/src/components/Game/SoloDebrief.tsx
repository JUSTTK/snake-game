import { useEffect, useRef, useState } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import { FOOD_MARKER_COLOR, type Direction, type Point } from '../../types/game';
import { isReverseDirection, keyToDirection } from '../../utils/direction';
import { RELAY_GOAL } from '../../utils/relay';
import { advanceRound, directionForKey, type Round } from '../../utils/singlePlayer';
import { Icon } from '../Common/Arcade';
import './soloDebrief.css';

interface SoloDebriefProps {
  round: Round;
  history: readonly Round[];
  visits?: ArrayLike<number>;
  longest?: number;
  lastDirection?: Direction;
  best: number;
  width: number;
  height: number;
  onRestart: () => void;
  onExit: () => void;
  onSetup: () => void;
}

type View = 'summary' | 'review' | 'heat';
const losses = {
  obstacle: '撞上障碍', boundary: '撞到边界', body: '撞到蛇身',
  timeout: '步数耗尽', trapped: '无路可走',
};
const moves = {
  LEFT: { x: -1, y: 0, arrow: '←', label: '向左', angle: -90 },
  UP: { x: 0, y: -1, arrow: '↑', label: '向上', angle: 0 },
  DOWN: { x: 0, y: 1, arrow: '↓', label: '向下', angle: 180 },
  RIGHT: { x: 1, y: 0, arrow: '→', label: '向右', angle: 90 },
};

function rating({ relay, snake, loss }: Round) {
  if (!loss) return 'SS';
  // Relay rewards completed legs, survival rewards score. The grade has no effect on either record.
  const progress = relay ? relay.cores : snake.score;
  const [s, a, b] = relay ? [10, 7, 4] : [50, 25, 10];
  return progress >= s ? 'S' : progress >= a ? 'A' : progress >= b ? 'B' : 'C';
}

interface PlotProps {
  width: number;
  height: number;
  frame: Round;
  heat?: ArrayLike<number>;
  hit?: Point;
}

function Plot({ width, height, frame, heat, hit }: PlotProps) {
  const { snake, food, obstacles, relay } = frame;
  const head = snake.body[0];
  const cells = heat && Array.from(heat);
  const peak = cells?.reduce((a, b) => Math.max(a, b), 1) ?? 1;
  const columns = Array.from({ length: width + 1 }, (_, i) => `M${i} 0v${height}`);
  const rows = Array.from({ length: height + 1 }, (_, i) => `M0 ${i}h${width}`);
  // A small gutter keeps collisions just outside the board visible.
  return (
    <svg className="debrief-map" viewBox={`-0.85 -0.85 ${width + 1.7} ${height + 1.7}`}
      role="img" aria-label={heat ? '蛇头经过的格子，越亮经过次数越多' : '蛇身与路障俯视图'}>
      <path d={columns.concat(rows).join('')} stroke="#315e85" strokeWidth=".033" />
      <rect width={width} height={height} fill="none" stroke="#80add4" strokeWidth=".07" />
      <path d={obstacles.map(({ x, y }) => `M${x + .2} ${y + .2}l.6 .6m0 -.6l-.6 .6`).join('')}
        stroke={heat ? '#a65fb4' : '#fc6ef7'} strokeWidth=".16" strokeLinecap="round" />
      {cells ? cells.map((n, i) => n > 0 && (
        <rect key={i} x={i % width + .04} y={Math.floor(i / width) + .04} width=".92" height=".92"
          fill="#61ffdf" opacity={.25 + .75 * Math.sqrt(n / peak)} rx=".13" />
      )) : (
        <>
          {food && <circle cx={food.pos.x + .5} cy={food.pos.y + .5} r=".34" fill={FOOD_MARKER_COLOR[food.type]} />}
          {relay?.ring && <circle cx={relay.ring.x + .5} cy={relay.ring.y + .5}
            r=".35" stroke="#54ffda" strokeWidth=".14" fill="none" />}
          <polyline points={snake.body.map(p => `${p.x + .5},${p.y + .5}`).join(' ')}
            stroke="#ff692f" strokeWidth=".55" fill="none" />
          {snake.body.slice(1).map(({ x, y }) => (
            <rect key={`${x}-${y}`} x={x + .1} y={y + .1} width=".8" height=".8" rx=".19" fill="#ccdae9" />
          ))}
          <g transform={`translate(${head.x + .5} ${head.y + .5}) rotate(${moves[snake.direction].angle})`}>
            <path d="M0 -.5L.47 .39 0 .22 -.47 .39Z" stroke="#ff722d" strokeWidth=".13" fill="#fff" />
            {snake.shielded && <circle r=".58" stroke="#ffcf52" strokeWidth=".09" fill="none" />}
          </g>
        </>
      )}
      {hit && <g transform={`translate(${hit.x + .5} ${hit.y + .5})`} className="debrief-hit">
        <rect x="-.5" y="-.5" width="1" height="1" rx=".12" fill="#ff3a42" />
        <path d="M-.26-.26L.26.26M-.26.26L.26-.26" stroke="white" strokeWidth=".13" />
      </g>}
    </svg>
  );
}

interface ReviewProps extends SoloDebriefProps {
  visits: ArrayLike<number>;
  heat: boolean;
  onView: (next: View) => void;
}

function Review({ history, round, width, height, visits, lastDirection, onView, heat }: ReviewProps) {
  const last = Math.max(0, history.length - 1);
  const [cursor, setCursor] = useState(last);
  const [playing, setPlaying] = useState(false);
  const [trial, setTrial] = useState<{ direction: Direction; round: Round }>();
  const start = history[cursor] ?? round;
  const frame = trial?.round ?? start;
  const currentLoss = trial ? frame.loss : cursor === last ? round.loss : undefined;
  const collision = currentLoss === 'obstacle' || currentLoss === 'body' || currentLoss === 'boundary';
  const head = start.snake.body[0];
  const move = moves[trial?.direction ?? lastDirection ?? start.snake.direction];
  const hit = collision ? { x: head.x + move.x, y: head.y + move.y } : undefined;
  const seek = (step: number) => {
    setCursor(step);
    setPlaying(false);
    setTrial(undefined);
  };

  useEffect(() => {
    if (!playing) return;
    if (cursor >= last) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setCursor(cursor + 1), 320);
    return () => window.clearTimeout(timer);
  }, [cursor, last, playing]);

  // Every trial branches from the selected immutable frame. Never dispatch the result
  // through the main loop, which would grant achievements and update saved scores.
  const tryStep = (direction: Direction) => {
    if (heat || isReverseDirection(start.snake.direction, direction)) return;
    setPlaying(false);
    setTrial({ direction, round: advanceRound(start, direction, width, height).round });
  };
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      const { controlScheme, keyBindings } = useSettingsStore.getState();
      const direction = directionForKey(event.key, controlScheme === 'custom' ? keyBindings : undefined)
        ?? keyToDirection(event.key);
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!event.repeat) onView('summary');
      } else if (direction && !(event.target instanceof HTMLInputElement)) {
        event.preventDefault();
        if (!event.repeat) tryStep(direction);
      } else if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
      }
      // Let native controls handle Space/Enter and arrow keys on the range input.
      if (event.key !== 'Tab') event.stopPropagation();
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  });

  const verdict = trial
    ? currentLoss ? losses[currentLoss] : frame.shieldSaved ? '护盾抵挡' : frame.food ? '安全通过' : '完成目标'
    : currentLoss ? losses[currentLoss] : '选择方向试走一步';
  const counts = Array.from(visits);
  const total = counts.reduce((sum, n) => sum + n, 0);
  return (
    <>
      <header className="debrief-header">
        <button onClick={() => onView('summary')}><Icon name="back" size={17} />返回结算</button>
        <span>{heat ? '本局轨迹' : '练习不计分'}</span>
      </header>
      <div className="debrief-review">
        <Plot width={width} height={height} frame={frame} heat={heat ? visits : undefined} hit={heat ? undefined : hit} />
        <div className="debrief-tools">
          <div className="debrief-tabs">
            <button aria-pressed={!heat} disabled={!history.length}
              onClick={() => onView('review')}>最后一拐</button>
            <button aria-pressed={heat} onClick={() => { seek(last); onView('heat'); }}>轨迹热力图</button>
          </div>
          {heat ? (
            <div className="debrief-heat-details">
              <strong>探索了 {counts.filter(Boolean).length} 格</strong>
              <span>共移动 {Math.max(0, total - 1)} 步</span>
              <span>单格最多经过 {counts.reduce((max, n) => Math.max(max, n), 0)} 次</span>
              <span>越亮的格子经过次数越多</span>
            </div>
          ) : (
            <>
              <div className="debrief-scrub">
                <button aria-label={playing ? '暂停回放' : '回放轨迹'} disabled={!last}
                  onClick={() => {
                    if (!playing && cursor === last) setCursor(0);
                    setTrial(undefined);
                    setPlaying(!playing);
                  }}>
                  <Icon name={playing ? 'pause' : 'play'} size={18} />
                </button>
                <input type="range" min={0} max={last} value={cursor} aria-label="回看最近轨迹"
                  disabled={!last} onChange={event => seek(event.currentTarget.valueAsNumber)} />
                <span>{last === cursor ? '最后一步' : `回退 ${last - cursor} 步`}</span>
              </div>
              <div className="debrief-verdict" role="status" data-bad={!!currentLoss}>
                {trial ? moves[trial.direction].label : '原路线'} · {verdict}
              </div>
              <div className="debrief-choices" role="group" aria-label="从当前格试走一步">
                {(Object.keys(moves) as Direction[]).filter(d => !isReverseDirection(start.snake.direction, d)).map(d => (
                  <button key={d} aria-label={moves[d].label} aria-pressed={trial?.direction === d}
                    onClick={() => tryStep(d)}>
                    <span aria-hidden>{moves[d].arrow}</span>{moves[d].label}
                  </button>
                ))}
              </div>
              <button className="debrief-text-action" onClick={() => seek(last)}>
                <Icon name="reset" size={16} />回到最后一步
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

export function SoloDebrief(props: SoloDebriefProps) {
  const { round, history, width, height, best, onRestart, onSetup, onExit } = props;
  const { relay, snake, loss } = round;
  const [view, setView] = useState<View>('summary');
  const panel = useRef<HTMLDivElement>(null);
  const summary = view === 'summary';
  const title = loss ? losses[loss] : relay ? '接力通关' : '全场通关';
  const difference = snake.score - best;
  const longest = props.longest ?? history.reduce((n, r) => Math.max(r.snake.body.length, n), snake.body.length);
  const visits = props.visits ?? history.reduce((map, r) => {
    const { x, y } = r.snake.body[0];
    map[y * width + x]++;
    return map;
  }, new Array<number>(width * height).fill(0));

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, [summary]);

  return (
    <div className="solo-debrief" onKeyDown={event => {
      if (event.key !== 'Tab' || !panel.current) return;
      const items = panel.current.querySelectorAll<HTMLElement>('button:enabled,input:enabled');
      if (event.shiftKey && (event.target === panel.current || event.target === items[0])) {
        event.preventDefault();
        items[items.length - 1]?.focus();
      } else if (!event.shiftKey && event.target === items[items.length - 1]) {
        event.preventDefault();
        items[0]?.focus();
      }
    }}>
      <div className="debrief-panel" role="dialog" aria-modal="true" aria-label={summary ? '本局结算' : '路线复盘'}
        ref={panel} tabIndex={-1} data-summary={summary}>
        {summary ? (
          <>
            <div className="debrief-header">
              <span>{relay ? '脉冲接力' : '经典生存'} / {loss ? '本局结束' : '挑战成功'}</span>
              <span>战斗评级 <strong>{rating(round)}</strong></span>
            </div>
            <div className="debrief-stats">
              <div>
                <h2 className="result">{title}</h2>
                <div className="debrief-score"><strong>{snake.score}</strong> 分</div>
                <div className="debrief-best" data-best={difference > 0}>
                  {difference > 0 ? `刷新纪录 +${difference}` : difference ? `距纪录还差 ${-difference} 分` : best ? '追平纪录' : '本局未得分'}
                </div>
                <span>历史最高 {Math.max(snake.score, best)} 分</span>
              </div>
              <button className="debrief-thumbnail" onClick={() => setView('heat')} aria-label="轨迹热力图">
                <Plot width={width} height={height} frame={round} heat={visits} />
                轨迹热力图 <Icon name="expand" size={14} />
              </button>
            </div>
            <div className="debrief-metrics">
              <span>最长 <strong>{longest}</strong> 节</span>
              {relay ? <>
                <span>核心 <strong>{relay.cores}</strong>/{RELAY_GOAL}</span>
                <span>穿环 <strong>{relay.rings}</strong> 次</span>
                <span>最高 <strong>{relay.bestStreak}</strong> 连击</span>
              </> : <span>探索 <strong>{Array.from(visits).filter(Boolean).length}</strong> 格</span>}
            </div>
            <div className="debrief-actions">
              <button className="debrief-restart" onClick={onRestart}><Icon name="reset" size={18} />再来一局</button>
              {!!history.length && (
                <button onClick={() => setView('review')}><Icon name="radar" size={19} />
                  {loss && loss !== 'timeout' && loss !== 'trapped' ? '碰撞复盘' : '路线复盘'}
                </button>
              )}
            </div>
            <div className="debrief-links">
              <button onClick={onSetup}>调整配置</button>
              <button onClick={onExit}>返回基地</button>
            </div>
          </>
        ) : <Review {...props} heat={view === 'heat'} onView={setView} visits={visits} />}
      </div>
    </div>
  );
}
