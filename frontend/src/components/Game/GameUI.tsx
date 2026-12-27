import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useKeyPress } from '../../hooks/useKeyPress';
import { soundManager } from '../../services/soundManager';
import { useGameStore } from '../../store/gameStore';
import { Icon, IconButton } from '../Common/Arcade';
import { CameraModeSelector } from './CameraModeSelector';
import type { CameraMode, ViewMode } from './CameraController';
import { MultiViewBoard } from './MultiViewBoard';
import { TacticalRadar } from './TacticalRadar';

const labels = { WAITING: '等待开始', PLAYING: '进行中', PAUSED: '已暂停', FINISHED: '已结束' };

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
  const action = !connected
    ? reconnect
    : state === 'WAITING'
      ? startGame
      : state === 'PAUSED'
        ? resumeGame
        : restartGame;
  const title = !connected
    ? '重新加入'
    : state === 'WAITING'
      ? '开始对局'
      : state === 'PAUSED'
        ? '继续对局'
        : '再来一局';
  const standings = room.players
    .slice()
    .sort((a, b) => Number(b.alive) - Number(a.alive) || (b.score ?? 0) - (a.score ?? 0));
  const winner = standings.find((s) => s.alive);
  const overlay = (
    <>
      {error && (
        <div className="server-error" role="alert">
          {error}
        </div>
      )}
      {(!playing || !connected) && (
        <div className="deploy">
          {state === 'FINISHED' && (
            <div className="result">{winner ? winner.name + ' 获胜' : '平局'}</div>
          )}
          <button className="mode primary" onClick={action}>
            <Icon name="play" />
            {title}
          </button>
        </div>
      )}
    </>
  );

  return (
    <main className="arena online">
      <header className="arena-top">
        <IconButton icon="back" label="离开房间" onClick={leave} />
        <h1>NEON SNAKE 3D</h1>
        <span className="room-name">房间 {room.id}</span>
        <div className="arena-actions">
          {playing && connected && <IconButton icon="pause" label="暂停对局" onClick={pauseGame} />}
          {state === 'PAUSED' && connected && (
            <IconButton icon="reset" label="重新开始" onClick={restartGame} />
          )}
          <IconButton
            icon="people"
            label="在线人数"
            onClick={() => document.getElementById('standings')?.scrollIntoView({ block: 'nearest' })}
          >
            {room.players.length}/4
          </IconButton>
        </div>
      </header>
      <div className="arena-layout">
        <MultiViewBoard
          room={room}
          selectedView={view}
          cameraMode={zoom}
          onSelectView={setView}
          focusSnakeId={mySnakeId ?? undefined}
          overlay={overlay}
          onSwipe={(direction) => {
            if (playing && me?.alive) moveSnake(direction);
          }}
        />
        <aside className="instruments">
          <div className="telemetry" id="standings">
            <div className="live-state">
              <span>{connected ? labels[state] : '连接中断'}</span>
              <small>排行榜</small>
            </div>
            {standings.map((s) => (
              <div className="player-row" key={s.id}>
                <i style={{ background: s.color }} />
                <span>
                  {s.name}
                  {s === me ? ' (你)' : ''}
                </span>
                {!s.alive && <small>{s.obstacle_hit ? '撞上障碍' : '出局'}</small>}
                <strong>{s.score ?? 0}</strong>
              </div>
            ))}
          </div>
          {(me?.shielded || me?.slowed) && (
            <div className="buffs">
              {me.shielded && <span>护盾 · {me.shield_timer ?? me.shieldTimer} 步</span>}
              {me.slowed && <span>减速 · {me.slow_timer ?? me.slowTimer} 步</span>}
            </div>
          )}
          <section className="map-display">
            <div className="radar-label">
              <Icon name="radar" size={18} /> 战术雷达
              {!!room.obstacles?.length && (
                <small className="barrier-key">障碍 {room.obstacles.length} 格</small>
              )}
            </div>
            <TacticalRadar room={room} focusSnakeId={mySnakeId ?? undefined} />
          </section>
          <CameraModeSelector cameraMode={zoom} onChange={setZoom} />
          <div className="key-guide">
            <span>
              转向<kbd>WASD / ↑↓←→</kbd>
            </span>
            <span>
              暂停 / 继续<kbd>SPACE</kbd>
            </span>
          </div>
        </aside>
      </div>
      <footer className="core-guide">
        {room.players.length < 2
          ? '至少 2 人才能开局，邀请好友输入相同的房间 ID。'
          : '避开霓虹 X 路障 · 最后一条存活的蛇获胜'}
      </footer>
    </main>
  );
}
