import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MultiViewBoard } from '../components/Game/MultiViewBoard';
import type { Room } from '../types/game';

vi.mock('../components/Game/ThreeJSGameBoard', () => ({ ThreeJSGameBoard: () => null }));
vi.mock('../components/Game/CameraController', () => ({ VIEW_MODES: [], VIEW_MODE_LABELS: {} }));

it('prioritizes a shield save over the next collision and clears the warning on pause', () => {
  const room: Room = {
    id: 'single-player-room',
    name: 'arena',
    created_at: '',
    updated_at: '',
    foods: [],
    players: [{ id: 'solo', color: '#fff', body: [{ x: 5, y: 1 }], direction: 'UP', alive: true }],
    game_state: 'PLAYING',
    map_size: { x: 20, y: 20 },
  };
  const props = {
    selectedView: 'top' as const,
    cameraMode: 'comfort' as const,
    onSelectView: vi.fn(),
    focusSnakeId: 'solo',
    room,
  };
  const { container, rerender } = render(<MultiViewBoard {...props} />);
  const warning = () => container.querySelector('.barrier-alert');
  expect(warning()).toHaveTextContent('前方边界 2 格');
  expect(warning()).toHaveAttribute('data-urgent', 'false');
  rerender(<MultiViewBoard {...props} shieldSaved />);
  expect(warning()).toHaveTextContent('护盾抵挡 · 立即转向');
  expect(warning()).toHaveAttribute('data-urgent', 'true');
  rerender(<MultiViewBoard {...props} room={{ ...room, game_state: 'PAUSED' }} shieldSaved />);
  expect(warning()).toBeNull();
});
