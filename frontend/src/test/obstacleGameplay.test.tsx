import { StrictMode, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SinglePlayerGame } from '../components/SinglePlayerGame';
import { useSettingsStore } from '../store/settingsStore';
import type { Point, Room } from '../types/game';

vi.mock('../components/Game/MultiViewBoard', () => ({
  MultiViewBoard: ({ room, overlay }: { room: Room; overlay?: ReactNode }) => (
    <>
      <output data-testid="room">{JSON.stringify(room)}</output>
      {overlay}
    </>
  ),
}));
vi.mock('../components/Game/CameraModeSelector', () => ({ CameraModeSelector: () => null }));
vi.mock('../services/soundManager', () => ({
  soundManager: {
    initialize: vi.fn(),
    setConfig: vi.fn(),
    setBackgroundMusicActive: vi.fn(),
    play: vi.fn(),
    playTurn: vi.fn(),
    playMoveTick: vi.fn(),
  },
}));

const room = (): Room => JSON.parse(screen.getByTestId('room').textContent!);
const press = (key: string) => fireEvent.keyDown(window, { key });
const button = (name: string) => screen.getByRole('button', { name });
const levels = ['标准', '困难', '极限'];

// A shortest path avoiding the initial body and food needs no reversals or power-ups.
function routeToWall({ players, foods, map_size, obstacles = [] }: Room) {
  const { x: width, y: height } = map_size;
  const index = ({ x, y }: Point) => y * width + x;
  const visited = new Set([...players[0].body, ...foods.map((food) => food.pos)].map(index));
  const walls = new Set(obstacles.map(index));
  const moves = [
    ['ArrowRight', 1, 0],
    ['ArrowLeft', -1, 0],
    ['ArrowUp', 0, -1],
    ['ArrowDown', 0, 1],
  ] as const;
  type Step = { key: string; dest: Point };
  const queue = [{ ...players[0].body[0], path: [] as Step[] }];
  for (const { x, y, path } of queue) {
    for (const [key, dx, dy] of moves) {
      const dest = { x: x + dx, y: y + dy };
      if (dest.x < 0 || dest.y < 0 || dest.x >= width || dest.y >= height) continue;
      if (visited.has(index(dest))) continue;
      const next = [...path, { key, dest }];
      if (walls.has(index(dest))) return next;
      visited.add(index(dest));
      queue.push({ ...dest, path: next });
    }
  }
  throw new Error('No obstacle reachable from the starting position');
}

describe('solo arena obstacles', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useSettingsStore.setState(useSettingsStore.getInitialState());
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

  it('previews denser layouts and locks the chosen arena through play, pause and redeployment', () => {
    let count = 0;
    for (const name of levels) {
      fireEvent.click(button(name));
      expect(button(name)).toHaveAttribute('aria-pressed', 'true');
      const preview = room();
      expect(preview.game_state).toBe('WAITING');
      expect(preview.obstacles?.length).toBeGreaterThan(count);
      count = preview.obstacles!.length;
    }
    const original = room().obstacles;
    fireEvent.click(button('更换布局'));
    const selected = room().obstacles;
    expect(selected).not.toEqual(original);
    expect(button('极限')).toHaveAttribute('aria-pressed', 'true');

    for (const state of ['PLAYING', 'PAUSED']) {
      press(' ');
      expect(room()).toMatchObject({ game_state: state, obstacles: selected });
      for (const name of [...levels, '更换布局']) {
        const control = screen.queryByRole('button', { name });
        if (control) expect(control).toBeDisabled();
      }
    }
    fireEvent.click(button('重新部署'));
    expect(room()).toMatchObject({ game_state: 'PLAYING', obstacles: selected });
  });

  it('stops at the last free cell on impact and retries the same arena with Space', () => {
    fireEvent.click(button('标准'));
    const preview = room();
    press(' ');
    const route = routeToWall(room());
    const hit = route.pop()!;
    for (const { key, dest } of route) {
      press(key);
      act(() => {
        vi.advanceTimersByTime(150);
      });
      expect(room().players[0].body[0]).toEqual(dest);
    }
    const before = room();
    expect(before.game_state).toBe('PLAYING');
    press(hit.key);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(room().game_state).toBe('FINISHED');
    expect(room().players[0]).toMatchObject({
      alive: false,
      score: 0,
      body: before.players[0].body,
      obstacle_hit: hit.dest,
    });

    press(' ');
    expect(room()).toMatchObject({ game_state: 'PLAYING', obstacles: preview.obstacles });
    expect(room().players[0]).toMatchObject({ alive: true, score: 0, body: preview.players[0].body });
    expect(room().players[0].obstacle_hit).toBeUndefined();
  });
});
