import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameStore } from '../store/gameStore';
import { gameAPI } from '../services/api';
import { soundManager } from '../services/soundManager';
import { Room } from '../types/game';

vi.mock('../services/api', () => ({
  gameAPI: {
    connect: vi.fn(),
    disconnect: vi.fn(),
    sendMessage: vi.fn(),
    onGameState: vi.fn(),
    onError: vi.fn(),
    onConnectionStateChange: vi.fn(),
  },
}));

vi.mock('../services/soundManager', () => ({
  soundManager: {
    initialize: vi.fn(),
    play: vi.fn(),
    playMoveTick: vi.fn(),
    setBackgroundMusicActive: vi.fn(),
  },
}));

describe('useGameStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGameStore.getState().disconnect();
  });

  it('should have correct initial state', () => {
    const state = useGameStore.getState();
    expect(state.room).toBeNull();
    expect(state.gameState).toBeNull();
    expect(state.mySnakeId).toBeNull();
    expect(state.connected).toBe(false);
    expect(state.error).toBeNull();
    expect(state.myPreviousScore).toBe(0);
    expect(state.myWasAlive).toBe(true);
  });

  it('should set room', () => {
    const room: Room = {
      id: 'room-1',
      name: 'Test Room',
      game_state: 'WAITING',
      players: [],
      foods: [],
      map_size: { x: 20, y: 15 },
      created_at: '',
      updated_at: '',
    };

    useGameStore.getState().setRoom(room);
    expect(useGameStore.getState().room).toEqual(room);
    expect(useGameStore.getState().gameState).toBe('WAITING');
  });

  it('should set connected', () => {
    useGameStore.getState().setConnected(true);
    expect(useGameStore.getState().connected).toBe(true);

    useGameStore.getState().setConnected(false);
    expect(useGameStore.getState().connected).toBe(false);
  });

  it('should set error', () => {
    useGameStore.getState().setError('test error');
    expect(useGameStore.getState().error).toBe('test error');

    useGameStore.getState().setError(null);
    expect(useGameStore.getState().error).toBeNull();
  });

  it('should set mySnakeId', () => {
    useGameStore.getState().setMySnakeId('snake-1');
    expect(useGameStore.getState().mySnakeId).toBe('snake-1');
  });

  it('should send MOVE when connected', () => {
    useGameStore.getState().setConnected(true);
    useGameStore.getState().moveSnake('UP');
    expect(gameAPI.sendMessage).toHaveBeenCalledWith('MOVE', 'UP');
  });

  it('should not send MOVE when disconnected', () => {
    useGameStore.getState().setConnected(false);
    useGameStore.getState().moveSnake('UP');
    expect(gameAPI.sendMessage).toHaveBeenCalledTimes(0);
  });

  it('should send START_GAME when connected', () => {
    useGameStore.getState().setConnected(true);
    useGameStore.getState().startGame();
    expect(gameAPI.sendMessage).toHaveBeenCalledWith('START_GAME');
    useGameStore.getState().startGame(true);
    expect(gameAPI.sendMessage).toHaveBeenLastCalledWith('START_GAME', 'COUNTDOWN');
  });

  it('should send RESTART_GAME when connected', () => {
    useGameStore.getState().setConnected(true);
    useGameStore.getState().restartGame();
    expect(gameAPI.sendMessage).toHaveBeenCalledWith('RESTART_GAME');
  });

  it('requests pause without changing state before server confirmation', () => {
    const room: Room = {
      id: 'room-1',
      name: 'Test Room',
      game_state: 'PLAYING',
      players: [],
      foods: [],
      map_size: { x: 20, y: 15 },
      created_at: '',
      updated_at: '',
    };
    useGameStore.getState().setRoom(room);
    useGameStore.getState().setConnected(true);

    useGameStore.getState().pauseGame();

    expect(useGameStore.getState().gameState).toBe('PLAYING');
    expect(gameAPI.sendMessage).toHaveBeenCalledWith('PAUSE');
  });

  it('should not pause when not playing', () => {
    const room: Room = {
      id: 'room-1',
      name: 'Test Room',
      game_state: 'WAITING',
      players: [],
      foods: [],
      map_size: { x: 20, y: 15 },
      created_at: '',
      updated_at: '',
    };
    useGameStore.getState().setRoom(room);
    useGameStore.getState().setConnected(true);

    useGameStore.getState().pauseGame();

    expect(gameAPI.sendMessage).toHaveBeenCalledTimes(0);
  });

  it('requests resume without changing state before server confirmation', () => {
    const room: Room = {
      id: 'room-1',
      name: 'Test Room',
      game_state: 'PAUSED',
      players: [],
      foods: [],
      map_size: { x: 20, y: 15 },
      created_at: '',
      updated_at: '',
    };
    useGameStore.getState().setRoom(room);
    useGameStore.getState().setConnected(true);

    useGameStore.getState().resumeGame();

    expect(useGameStore.getState().gameState).toBe('PAUSED');
    expect(gameAPI.sendMessage).toHaveBeenCalledWith('RESUME');
  });

  it('should leave room and disconnect', () => {
    useGameStore.getState().setConnected(true);
    useGameStore.getState().leaveRoom();

    expect(gameAPI.sendMessage).toHaveBeenCalledWith('LEAVE');
    expect(gameAPI.disconnect).toHaveBeenCalled();
    expect(useGameStore.getState().connected).toBe(false);
    expect(useGameStore.getState().room).toBeNull();
  });

  it('rejects failed room admission so the login page can stay open', async () => {
    vi.mocked(gameAPI.connect).mockRejectedValueOnce(new Error('房间已满'));
    await expect(useGameStore.getState().connect('r', 'p1', '玩家')).rejects.toThrow('房间已满');
    expect(useGameStore.getState()).toMatchObject({ connected: false, room: null, error: '房间已满' });
  });

  it('handles server state transitions, reconnects and new-round score resets', async () => {
    await useGameStore.getState().connect('r', 'p1', '玩家');
    const notify = vi.mocked(gameAPI.onGameState).mock.calls[0][0];
    const state = (id: string, score: number, game_state = 'PLAYING') => notify({
      type: 'GAME_STATE',
      data: {
        id: 'r', game_state,
        players: [{id, player_id: 'p1', score, alive: true, body: [{x: 3, y: 4}]}],
      },
    });
    state('first', 0, 'WAITING');
    state('first', 0);
    state('first', 10);
    expect(soundManager.play).toHaveBeenLastCalledWith('eat_normal');
    state('first', 30);
    expect(soundManager.play).toHaveBeenLastCalledWith('eat_special');
    state('first', 30, 'PAUSED');
    expect(useGameStore.getState().gameState).toBe('PAUSED');
    state('first', 0);
    expect(useGameStore.getState().myPreviousScore).toBe(0);
    state('first', 10);
    expect(soundManager.play).toHaveBeenLastCalledWith('eat_normal');
    state('replacement', 0);
    expect(useGameStore.getState()).toMatchObject({mySnakeId: 'replacement', myPreviousScore: 0});
  });

  it('should reset state on disconnect', () => {
    const room: Room = {
      id: 'room-1',
      name: 'Test Room',
      game_state: 'PLAYING',
      players: [],
      foods: [],
      map_size: { x: 20, y: 15 },
      created_at: '',
      updated_at: '',
    };
    useGameStore.getState().setRoom(room);
    useGameStore.getState().setConnected(true);
    useGameStore.getState().setMySnakeId('snake-1');
    useGameStore.getState().setError('some error');

    useGameStore.getState().disconnect();

    const state = useGameStore.getState();
    expect(state.connected).toBe(false);
    expect(state.room).toBeNull();
    expect(state.gameState).toBeNull();
    expect(state.mySnakeId).toBeNull();
    expect(state.myPreviousScore).toBe(0);
    expect(state.myWasAlive).toBe(true);
    expect(state.error).toBeNull();
  });
});
