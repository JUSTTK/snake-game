import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { BrowserRouter, Route, Routes, Link, useNavigate } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useGameStore } from './store/gameStore';
import { useSettingsStore } from './store/settingsStore';
import { chooseLivery, getLivery, liveries } from './utils/livery';
import { Icon, IconButton, Mark } from './components/Common/Arcade';
import { SettingsPanel } from './components/Common/SettingsPanel';
import { AchievementsPanel } from './components/Common/AchievementsPanel';
import './arcade.css';
import './arena.css';

const SinglePlayerGame = lazy(() =>
  import('./components/SinglePlayerGame').then((m) => ({ default: m.SinglePlayerGame }))
);
const GameUI = lazy(() => import('./components/Game/GameUI').then((m) => ({ default: m.GameUI })));
const Showroom = lazy(() => import('./components/Game/Showroom'));

function Title() {
  return (
    <h1 aria-label="NEON SNAKE 3D" className="wordmark">
      <svg viewBox="0 0 440 176" fill="currentColor" aria-hidden="true">
        <g transform="translate(31 2) skewX(-10)">
          <path d="M0 76V0H24L57 44V0H78V76H55L21 31V76ZM86 0H156V17H108V29H149V46H108V59H156V76H86Z" />
          <path
            fillRule="evenodd"
            d="M177 0H232L245 13V63L232 76H177L164 63V13ZM190 18L186 22V54L190 58H219L223 54V22L219 18Z"
          />
          <path d="M253 76V0H277L310 44V0H331V76H308L274 31V76Z" />
          <path
            fill="var(--hot)"
            d="M347 0H372L377 5V16L373 19L377 22V34L372 39H347V31H365L367 29V24L365 23H352V16H365L367 14V10L365 8H347Z"
          />
          <path
            fill="var(--hot)"
            fillRule="evenodd"
            d="M382 0H406L414 8V31L406 39H382ZM392 8V31H402L404 28V11L402 8Z"
          />
        </g>
        <g transform="translate(16 88) skewX(-10) scale(1.06 1.11)" fill="var(--hot)">
          <path d="M13 0H74V17H25L22 20V27L25 30H63L76 43V63L63 76H0V59H51L54 56V49L51 46H13L0 33V13Z" />
          <path d="M84 76V0H108L141 44V0H162V76H139L105 31V76Z" />
          <path
            fillRule="evenodd"
            d="M166 76L197 0H227L257 76H233L228 63H195L190 76ZM201 46H222L212 17Z"
          />
          <path d="M261 0H283V29H292L315 0H341L310 37L343 76H315L292 47H283V76H261ZM347 0H417V17H369V29H410V46H369V59H417V76H347Z" />
        </g>
      </svg>
    </h1>
  );
}

function Garage({ login = false }: { login?: boolean }) {
  const navigate = useNavigate();
  const [finish, setFinish] = useState(getLivery);
  const index = liveries.indexOf(finish);
  const {
    achievements,
    achievementState,
    setSettingsPanelOpen,
    setAchievementsPanelOpen,
    soundEnabled,
    musicEnabled,
    setMusicEnabled,
    setSoundEnabled,
  } = useSettingsStore();
  const sound = soundEnabled || musicEnabled;
  const [best] = useState(() => {
    try {
      return Number(localStorage.getItem('snakeHighScore')) || 0;
    } catch {
      return 0;
    }
  });
  return (
    <main className="garage" style={{ '--hot': finish.accent } as CSSProperties}>
      <div className="horizon" />
      <div className="stage" aria-hidden>
        <div className="aureole">
          <span />
        </div>
        <div className="model">
          <Suspense fallback={<span className="model-loading" />}>
            <Showroom {...finish} />
          </Suspense>
        </div>
      </div>
      <header className="garage-top">
        <div className="brand">
          <Mark />
          <i />
          {login ? '多人模式' : '游戏大厅'}
        </div>
        <div className="toolbar">
          <IconButton
            label={sound ? '静音' : '开启声音'}
            icon={sound ? 'sound' : 'mute'}
            onClick={() => {
              setMusicEnabled(!sound);
              setSoundEnabled(!sound);
            }}
          />
          <IconButton label="成就" icon="trophy" onClick={() => setAchievementsPanelOpen(true)} />
          <IconButton label="设置" icon="settings" onClick={() => setSettingsPanelOpen(true)} />
        </div>
      </header>
      <div className="menu">
        {login ? (
          <Login />
        ) : (
          <>
            <Title />
            <p className="tagline">赛博机甲 · 全息三视角贪吃蛇</p>
            <div className="modes">
              <button className="mode primary" onClick={() => navigate('/single-player')}>
                <Icon name="solo" size={26} />
                单机模式 <small>SOLO</small>
                <Icon name="arrow" size={23} />
              </button>
              <button className="mode" onClick={() => navigate('/multiplayer')}>
                <Icon name="people" size={26} />
                多人模式 <small>MULTIPLAYER</small>
                <Icon name="arrow" size={23} />
              </button>
            </div>
          </>
        )}
      </div>
      <footer className="garage-foot">
        <div className="record">
          <Icon name="trophy" size={18} /> 经典最高分{' '}
          <strong>{Math.max(best, achievementState.highScore)}</strong>
          <i />
          <Icon name="medal" size={19} /> 成就{' '}
          <strong>
            {achievements.filter((a) => a.unlocked).length} / {achievements.length}
          </strong>
        </div>
        <div className="swatches">
          <IconButton
            label="上一款涂装"
            icon="prev"
            onClick={() => setFinish(chooseLivery(index - 1))}
          />
          <div aria-live="polite">
            <div className="finish-name">
              单机涂装 <b>{finish.name}</b>
            </div>
            <div className="swatch-line">
              {liveries.map((l, i) => (
                <span key={l.name} className={index === i ? 'on' : ''} />
              ))}
            </div>
          </div>
          <IconButton
            label="下一款涂装"
            icon="next"
            onClick={() => setFinish(chooseLivery(index + 1))}
          />
        </div>
      </footer>
      <SettingsPanel />
      <AchievementsPanel />
    </main>
  );
}

function Login() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  useEffect(
    () => () => {
      if (pending.current) useGameStore.getState().disconnect();
    },
    []
  );
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const [room, id, name] = ['room', 'id', 'name'].map((key) => String(data.get(key) ?? '').trim());
    if (!room || !id || !name) return setError('请填写完整的房间和玩家信息。');
    setBusy(true);
    setError('');
    pending.current = true;
    try {
      await useGameStore.getState().connect(room, id, name);
      pending.current = false;
      navigate('/game');
    } catch (err) {
      setError(err instanceof Error ? err.message : '连接游戏服务器失败，请检查网络后重试。');
      setBusy(false);
      pending.current = false;
    }
  };
  const [player] = useState(() => Math.floor(1000 + 9000 * Math.random()));
  return (
    <form className="login" onSubmit={submit}>
      <Link to="/">
        <Icon name="back" size={16} /> 返回大厅
      </Link>
      <h1>多人联机接入终端</h1>
      <p>与好友输入相同的房间 ID，最多 4 人同场竞技。</p>
      {[
        ['room', '房间 ID', 'test-room'],
        ['id', '玩家 ID', 'player' + player],
        ['name', '玩家昵称', '玩家' + player],
      ].map(([key, label, value]) => (
        <label key={key}>
          {label}
          <input
            name={key}
            placeholder={'请输入' + label}
            maxLength={key === 'name' ? 32 : 64}
            defaultValue={value}
            disabled={busy}
          />
        </label>
      ))}
      {error && (
        <div className="login-error" role="alert">
          {error}
        </div>
      )}
      <button className="mode primary" disabled={busy}>
        {busy ? '正在接入服务器…' : '接入全息战场'}
        <Icon name="arrow" />
      </button>
    </form>
  );
}

export function App() {
  const theme = useSettingsStore((s) => s.theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return (
    <ErrorBoundary>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Suspense
          fallback={
            <div className="loading-screen">
              <Mark />
              正在加载竞技场…
            </div>
          }
        >
          <Routes>
            <Route path="/" element={<Garage />} />
            <Route path="/single-player" element={<SinglePlayerGame />} />
            <Route path="/multiplayer" element={<Garage login />} />
            <Route path="/game" element={<GameUI />} />
            <Route
              path="*"
              element={
                <Link className="loading-screen" to="/">
                  页面未找到 · 返回大厅
                </Link>
              }
            />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
