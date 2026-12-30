import { useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useKeyPress } from '../../hooks/useKeyPress';
import { soundManager } from '../../services/soundManager';
import { useGameStore } from '../../store/gameStore';
import type { Snake } from '../../types/game';
import { Icon } from '../Common/Arcade';
import type { CameraMode, ViewMode } from './CameraController';
import { MultiViewBoard } from './MultiViewBoard';
import { RadarDock } from './TacticalRadar';
import './multiplayer.css';

const team = (s: Snake) => ({ '--team': s.color }) as CSSProperties;

// Reuse the same insignia on the starting grid and the podium.
function Helmet() {
  return (
    <svg viewBox="0 0 60 64" className="mp-helmet" aria-hidden>
      <path d="M2 8l10 5 8-8h20l8 8 10-5-5 27-8 17-15 8-15-8-8-17z" fill="currentColor" opacity=".23" />
      <path d="M9 17 21 4h18l12 13-8 7-13 2-13-2z" fill="currentColor" />
      <path d="M15 19 23 8h14l8 11-15 4z" fill="#effaff" opacity=".74" />
      <path d="M3 13 21 29l-7 2-6-4zm54 0L39 29l7 2 6-4z" fill="currentColor" />
      <path d="m10 31 16 5-6 3-7-2zm40 0-16 5 6 3 7-2z" fill="#f2fbff" />
      <path d="M14 40 30 46l16-6-4 11-12 6-12-6zm9-10h14l-7 11z" fill="currentColor" />
      <path d="m21 47 9 4 9-4-9 7z" fill="#071121" />
    </svg>
  );
}

function Countdown({ ms }: { ms: number }) {
  const seconds = Math.ceil(ms / 1000);
  const [go, setGo] = useState(false);
  useEffect(() => {
    if (seconds) {
      setGo(true);
      return;
    }
    if (!go) return;
    const timeout = window.setTimeout(() => setGo(false), 460);
    return () => window.clearTimeout(timeout);
  }, [seconds, go]);
  if (!seconds && !go) return null;
  return (
    <div className="mp-count" key={seconds} role="status" data-go={!seconds}>
      <b>{seconds || 'GO'}</b>
      {seconds > 0 && <span>准备转向</span>}
    </div>
  );
}

// Shared across mounts so rapid route re-entry or React StrictMode remounts
// cancel a pending disconnect scheduled by the previously unmounted instance.
let pendingDisconnectTimer: number | undefined;

export function GameUI() {
  const navigate = useNavigate();
  const {
    room,
    mySnakeId,
    connected,
    error,
    moveSnake,
    pauseGame,
    resumeGame,
    startGame,
    restartGame,
    leaveRoom,
    connect,
  } = useGameStore();
  const [view, setView] = useState<ViewMode>('isometric');
  const [zoom, setZoom] = useState<CameraMode>('comfort');
  const [showRank, setShowRank] = useState(true);
  const [watchId, setWatchId] = useState<string>();
  useKeyPress();

  useEffect(() => {
    if (pendingDisconnectTimer !== undefined) {
      window.clearTimeout(pendingDisconnectTimer);
      pendingDisconnectTimer = undefined;
    }
    return () => {
      pendingDisconnectTimer = window.setTimeout(() => {
        pendingDisconnectTimer = undefined;
        useGameStore.getState().disconnect();
      }, 0);
    };
  }, []);
  useEffect(() => {
    soundManager.setBackgroundMusicActive(connected && room?.game_state === 'PLAYING');
    return () => soundManager.setBackgroundMusicActive(false);
  }, [connected, room?.game_state]);

  const leave = () => {
    leaveRoom();
    navigate('/multiplayer');
  };
  if (!room)
    return (
      <main className="loading-screen">
        <span>{error || (connected ? '正在同步房间…' : '尚未加入房间')}</span>
        <button className="mode" onClick={leave}>
          返回联机大厅
        </button>
      </main>
    );

  const me = room.players.find((s) => s.id === mySnakeId);
  const state = room.game_state;
  const playing = state === 'PLAYING';
  const reconnect = () => {
    if (!me?.player_id) return leave();
    connect(room.id, me.player_id, me.name || '玩家').catch(() => {
      /* store displays the reason */
    });
  };
  const waiting = state === 'WAITING';
  const finished = state === 'FINISHED';
  const paused = state === 'PAUSED';
  const standings = room.players
    .slice()
    .sort((a, b) => Number(b.alive) - Number(a.alive) || (b.score ?? 0) - (a.score ?? 0));
  const alive = standings.filter((s) => s.alive);
  const winner = finished && alive.length === 1 ? alive[0] : undefined;
  const spectator = playing && me?.alive === false;
  const focus = spectator
    ? alive.find((s) => s.id === watchId) ?? alive[0]
    : winner ?? me;
  const seats = room.max_players ?? 4;
  const count = room.players.length;
  const duel = connected && playing && alive.length === 2;
  const changeFocus = () => {
    const next = focus ? alive.indexOf(focus) + 1 : 0;
    setWatchId(alive[next % alive.length]?.id);
  };

  const overlay = (
    <>
      <div className="mp-shade" aria-hidden />
      <div className="mp-tools">
        <button type="button" className="hud-circle" aria-label="离开房间" title="离开房间" onClick={leave}>
          <Icon name="back" />
        </button>
        {playing && me?.alive && connected && (
          <button type="button" className="hud-circle" aria-label="暂停对局" title="暂停对局" onClick={pauseGame}>
            <Icon name="pause" />
          </button>
        )}
      </div>
      <header className="mp-telemetry">
        <h1><i />{duel ? '双人决战' : '多人竞技'}</h1>
        {playing ? (
          <>
            <button className="mp-ranking-toggle" aria-expanded={showRank} aria-label="排行榜"
              onClick={() => setShowRank(!showRank)}>
              <Icon name="people" size={16} /> 存活 {alive.length}/{count}
              <Icon name="next" size={14} />
            </button>
            {showRank && (
              <ol className="mp-ranks" aria-label="实时排名">
                {standings.map((s) => (
                  <li key={s.id} style={team(s)} data-out={!s.alive} data-self={s === me}>
                    <i />
                    <span>{s.name}</span>
                    {s === me && <em>你</em>}
                    {!s.alive && <small>{s.obstacle_hit ? '撞上障碍' : '出局'}</small>}
                    <strong>{s.score ?? 0}</strong>
                  </li>
                ))}
              </ol>
            )}
          </>
        ) : (
          <div className="mp-room-id">
            <span title={room.id}>房间 {room.id}</span>
            <small><Icon name="people" size={15} />{count}/{seats}</small>
          </div>
        )}
      </header>

      {playing && connected && (
        <>
          <Countdown ms={room.countdown_ms ?? 0} />
          {spectator ? (
            <button type="button" className="mp-watch" aria-label="切换观战玩家" onClick={changeFocus}>
              <small>已出局 · 正在观战</small>
              <strong>{focus?.name}</strong><Icon name="next" size={16} />
            </button>
          ) : (
            <div className="mp-points">
              {me?.shielded && <span className="mp-shield">护盾 {me.shield_timer ?? me.shieldTimer}</span>}
              {me?.slowed && <span>减速 {me.slow_timer ?? me.slowTimer}</span>}
              <div><b>{me?.score ?? 0}</b> 得分</div>
            </div>
          )}
          <RadarDock room={room} focusSnakeId={focus?.id} />
        </>
      )}

      {(!playing || !connected) && (
        <section className="mp-dock" aria-label="房间状态" data-placement={connected && (waiting || winner) ? 'low' : 'center'}>
          {!connected ? (
            <div className="mp-sheet">
              <h2>连接中断</h2>
              <p>{error || '正在尝试重新连接…'}</p>
              <button className="mp-primary" onClick={reconnect}>重新加入</button>
            </div>
          ) : paused ? (
            <div className="mp-sheet">
              <h2>对局已暂停</h2>
              {me?.alive ? (
                <>
                  <button className="mp-primary" onClick={resumeGame}><Icon name="play" />继续对局</button>
                  <button className="mp-secondary" onClick={restartGame}><Icon name="reset" />重新开始</button>
                </>
              ) : <p>等待场上玩家恢复对局</p>}
            </div>
          ) : (
            <div className="mp-sheet">
              {finished && (
                winner ? (
                  <div className="mp-champion" style={team(winner)}>
                    <Helmet />
                    <div>
                      <span><Icon name="trophy" size={17} />{winner === me ? '你赢了' : '本局冠军'}</span>
                      <h2>{winner.name} 获胜</h2>
                    </div>
                  </div>
                ) : <h2>平局</h2>
              )}
              <ul className="mp-grid" aria-label={waiting ? '参赛玩家' : '本局战绩'}>
                {(waiting ? room.players : standings).map((s) => (
                  <li style={team(s)} key={s.id}>
                    <Helmet />
                    <div>
                      <span title={s.name}>{s.name}</span>
                      <small>{s === me && <em>你</em>}{waiting ? '就绪' : (s.score ?? 0) + ' 分'}</small>
                    </div>
                  </li>
                ))}
                {waiting && count < 2 && <li className="mp-invite"><Icon name="people" />等待对手</li>}
              </ul>
              {waiting && (
                <p>{count < 2 ? '邀请好友输入相同的房间 ID，至少 2 人才能开局。' : '倒数 3 秒后出发，最后存活的玩家获胜。'}</p>
              )}
              <button className="mp-primary" disabled={waiting && count < 2}
                onClick={waiting ? () => startGame(true) : restartGame}>
                <Icon name={waiting ? 'play' : 'reset'} />
                {waiting ? '开始对局' : '再来一局'}
              </button>
            </div>
          )}
        </section>
      )}
      {connected && error && (
        <div className="mp-error" role="alert">
          {error}
          <button aria-label="关闭错误提示" onClick={() => useGameStore.getState().setError(null)}>×</button>
        </div>
      )}
    </>
  );

  return (
    <main className="online-screen" data-duel={duel} data-disconnected={!connected} data-pause={playing && !!me?.alive}>
      <MultiViewBoard
        room={room}
        selectedView={view}
        cameraMode={winner ? 'tight' : zoom}
        onChangeCamera={setZoom}
        onSelectView={setView}
        focusSnakeId={focus?.id}
        overlay={overlay}
        onSwipe={(direction) => {
          if (playing && me?.alive) moveSnake(direction);
        }}
      />
    </main>
  );
}
