import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameUI } from '../components/Game/GameUI';
import { useGameStore } from '../store/gameStore';
import { type Room } from '../types/game';

vi.mock('../components/Game/MultiViewBoard', () => ({
  MultiViewBoard: ({ overlay, focusSnakeId }: { overlay: ReactNode; focusSnakeId: string }) => (
    <div data-testid="board" data-focus={focusSnakeId}>{overlay}</div>
  ),
}));

const lobby: Room = {
  id: 'test',
  name: 'test',
  created_at: '',
  updated_at: '',
  foods: [],
  game_state: 'WAITING',
  players: [
    { id: 'a', name: '一号', body: [{ x: 2, y: 4 }], alive: true, direction: 'RIGHT', color: '#4ade80' },
    { id: 'b', name: '二号', body: [{ x: 11, y: 4 }], alive: true, direction: 'LEFT', color: '#38bdf8' },
  ],
  max_players: 3,
  map_size: { x: 20, y: 15 },
};

function openRoom(room: Room) {
  useGameStore.setState({ room, gameState: room.game_state, connected: true, mySnakeId: 'a' });
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <GameUI />
    </MemoryRouter>
  );
}

function update(room: Room) {
  act(() => useGameStore.getState().setRoom(room));
}

describe('联机竞技场', () => {
  afterEach(() => {
    cleanup();
    useGameStore.setState(useGameStore.getInitialState());
  });

  it('uses capacity and the actual countdown from server snapshots', () => {
    openRoom({ ...lobby, players: lobby.players.slice(0, 1) });
    expect(screen.getByText('1/3')).toBeInTheDocument();
    expect(screen.getByText('开始对局')).toBeDisabled();
    update(lobby);
    expect(screen.getByText('开始对局')).toBeEnabled();
    const playing = { ...lobby, game_state: 'PLAYING' } as const;
    update({ ...playing, countdown_ms: 2000 });
    expect(screen.getByRole('status')).toHaveTextContent('2');
    update(playing);
    expect(screen.getByRole('status')).toHaveTextContent('GO');
    expect(screen.getByText('双人决战')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('排行榜'));
    expect(screen.queryByText('二号')).not.toBeInTheDocument();
  });

  it('lets eliminated players spectate survivors without pausing their game', () => {
    const [a, b] = lobby.players;
    const players = [
      { ...a, alive: false, score: 50 },
      b,
      { ...b, id: 'c', name: '三号', color: '#f472b6' },
    ];
    openRoom({ ...lobby, game_state: 'PLAYING', players });
    expect(screen.queryByLabelText('暂停对局')).not.toBeInTheDocument();
    expect(screen.getByTestId('board')).toHaveAttribute('data-focus', 'b');
    fireEvent.click(screen.getByLabelText('切换观战玩家'));
    expect(screen.getByTestId('board')).toHaveAttribute('data-focus', 'c');
    update({ ...lobby, game_state: 'FINISHED', players: [players[0], b] });
    expect(screen.getByText('二号 获胜')).toBeInTheDocument();
    expect(screen.getByTestId('board')).toHaveAttribute('data-focus', 'b');
    expect(screen.getByText('再来一局')).toBeEnabled();
  });
});
