import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SinglePlayerGame } from '../components/SinglePlayerGame';
import { soundManager } from '../services/soundManager';
import { useSettingsStore } from '../store/settingsStore';
import type { Room } from '../types/game';

vi.mock('../components/Game/MultiViewBoard', () => ({
  MultiViewBoard: ({ room }: { room: Room }) => <output data-testid="room">{JSON.stringify(room)}</output>,
}));
vi.mock('../components/Game/CameraModeSelector', () => ({ CameraModeSelector: () => null }));
vi.mock('../services/soundManager', () => ({
  soundManager: {
    initialize: vi.fn(), setConfig: vi.fn(), setBackgroundMusicActive: vi.fn(),
    play: vi.fn(), playTurn: vi.fn(), playMoveTick: vi.fn(),
  },
}));

const room = (): Room => JSON.parse(screen.getByTestId('room').textContent!);
const key = (key: string) => fireEvent.keyDown(window, { key });
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('solo game timer and input', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useSettingsStore.setState(useSettingsStore.getInitialState());
    localStorage.setItem('snakeHighScore', '19');
    render(
      <StrictMode>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <SinglePlayerGame />
        </MemoryRouter>
      </StrictMode>
    );
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('starts by space and consumes two rapid turns on successive ticks', () => {
    expect(room().game_state).toBe('WAITING');
    key(' ');
    key('w');
    key('ArrowLeft');
    advance(150);
    expect(room().players[0].body[0]).toEqual({ x: 10, y: 9 });
    advance(150);
    expect(room().players[0].body[0]).toEqual({ x: 9, y: 9 });
  });

  it('stops for overlays and focus loss, waiting for an explicit resume', () => {
    key(' ');
    key('Escape');
    expect(room().game_state).toBe('PAUSED');
    key(' ');
    advance(1000);
    key('Escape');
    expect(room().game_state).toBe('PAUSED');
    key(' ');
    advance(150);
    fireEvent.blur(window);
    advance(1000);
    expect(room().game_state).toBe('PAUSED');
    expect(room().players[0].body[0]).toEqual({ x: 11, y: 10 });
  });

  it('scores once in StrictMode and preserves an older record', () => {
    key(' ');
    advance(750);
    expect(room().players[0].score).toBe(1);
    expect(useSettingsStore.getState().achievementState.totalFoodEaten).toBe(1);
    expect(localStorage.getItem('snakeHighScore')).toBe('19');
    expect(soundManager.play).toHaveBeenCalledTimes(2);
  });

  it('keeps relay progress on pause, allows a look at the next target and saves separate records', () => {
    const select = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    select('脉冲接力');
    expect(room().pulseRing).toEqual({ x: 13, y: 9 });
    key(' ');
    advance(3 * 170);
    key('ArrowUp');
    advance(170);
    expect(room().pulseRing).toBeUndefined();
    expect(room().players[0].score).toBe(3);
    expect(room().players[0].body).toHaveLength(6);
    expect(useSettingsStore.getState().achievementState.totalFoodEaten).toBe(0);
    key(' ');
    advance(5000);
    expect(screen.getByLabelText('接力进度')).toHaveTextContent('剩余 13 步');
    key(' ');
    key('ArrowRight');
    advance(340);
    key('ArrowDown');
    advance(170);
    expect(room().players[0].score).toBe(4);
    expect(room().foods[0].type).toBe('SHIELD');
    expect(useSettingsStore.getState().achievementState).toMatchObject({ totalFoodEaten: 1, highScore: 0 });
    expect(localStorage.getItem('snakeHighScore')).toBe('19');
    expect(localStorage.getItem('snakeRelay:standard')).toBe('4');
    advance(469);
    expect(room().players[0].body[0]).toEqual({ x: 15, y: 10 });
    advance(1);
    expect(room().players[0].body[0]).toEqual({ x: 15, y: 11 });
    key(' ');
    select('重新部署');
    expect(room().players[0].score).toBe(0);
    expect(screen.getByLabelText('接力进度')).toHaveTextContent('剩余 17 步');
    advance(1700);
    expect(room().game_state).toBe('PLAYING');
    advance(300);
    expect(room().game_state).toBe('FINISHED');
    select('调整配置');
    select('困难');
    expect(screen.getByText('困难纪录').nextElementSibling).toHaveTextContent('0');
    select('经典生存');
    expect(room().pulseRing).toBeUndefined();
    expect(screen.getByText('历史最高').nextElementSibling).toHaveTextContent('19');
  });

  it('counts a completed board once, stops its timer and permits a fresh round', () => {
    cleanup();
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <SinglePlayerGame width={3} height={1} />
      </MemoryRouter>
    );
    key(' ');
    advance(900);
    expect(room()).toMatchObject({ game_state: 'FINISHED', foods: [] });
    expect(useSettingsStore.getState().achievementState).toMatchObject({
      totalGamesPlayed: 1, totalDeaths: 0, gamesWithoutDeath: 1, totalFoodEaten: 1,
    });
    key(' ');
    advance(149);
    expect(room().game_state).toBe('PLAYING');
    expect(room().players[0].score).toBe(0);
  });
});
