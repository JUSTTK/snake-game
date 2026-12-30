import { create } from 'zustand';
import { Direction, GameState, Room } from '../types/game';
import { gameAPI } from '../services/api';
import { soundManager } from '../services/soundManager';
import { sameBarriers } from '../utils/barriers';

interface GameStateStore {
  room: Room | null;
  gameState: GameState | null;
  mySnakeId: string | null;
  myPreviousScore: number;
  myWasAlive: boolean;
  connected: boolean;
  error: string | null;
  setRoom: (room: Room) => void;
  setMySnakeId: (snakeId: string) => void;
  setConnected: (connected: boolean) => void;
  setError: (error: string | null) => void;
  moveSnake: (direction: Direction) => void;
  startGame: (withCountdown?: boolean) => void;
  pauseGame: () => void;
  resumeGame: () => void;
  restartGame: () => void;
  leaveRoom: () => void;
  connect: (roomID: string, playerID: string, playerName: string) => Promise<void>;
  disconnect: () => void;
}

const initialState = {
  room: null,
  gameState: null,
  mySnakeId: null,
  myPreviousScore: 0,
  myWasAlive: true,
  connected: false,
  error: null,
};

export const useGameStore = create<GameStateStore>((set, get) => ({
  ...initialState,

  setRoom: (room) => set({ room, gameState: room.game_state }),
  setMySnakeId: (snakeId) => set({ mySnakeId: snakeId }),
  setConnected: (connected) => set({ connected }),
  setError: (error) => set({ error }),

  moveSnake: (direction) => {
    const { connected } = get();
    if (connected) {
      gameAPI.sendMessage('MOVE', direction);
    }
  },

  startGame: (withCountdown = false) => {
    const { connected } = get();
    if (connected) {
      if (withCountdown) gameAPI.sendMessage('START_GAME', 'COUNTDOWN');
      else gameAPI.sendMessage('START_GAME');
    }
  },

  pauseGame: () => {
    const { connected, gameState } = get();
    if (connected && gameState === 'PLAYING') {
      // Only a server broadcast confirms a transition. Rate-limited requests
      // must not leave the client playing while the room is actually paused.
      gameAPI.sendMessage('PAUSE');
    }
  },

  resumeGame: () => {
    const { connected, gameState } = get();
    if (connected && gameState === 'PAUSED') {
      gameAPI.sendMessage('RESUME');
    }
  },

  restartGame: () => {
    const { connected } = get();
    if (connected) {
      gameAPI.sendMessage('RESTART_GAME');
    }
  },

  leaveRoom: () => {
    const { connected } = get();
    if (connected) {
      gameAPI.sendMessage('LEAVE');
    }
    get().disconnect();
  },

  connect: async (roomID: string, playerID: string, playerName: string) => {
    soundManager.initialize();
    set(initialState);

    try {
      gameAPI.onGameState((message) => {
        const data = message.data as Room | undefined;
        if (!data) {
          return;
        }

        const previous = get();
        // The server allocates a new snake ID when the same player reconnects.
        const snake = data.players.find((player) => player.player_id === playerID);
        const score = snake?.score ?? 0;
        const alive = snake?.alive ?? true;
        const changedState = data.game_state !== previous.gameState;
        const changedRoster = data.players.length !== previous.room?.players.length;
        set({
          room:
            previous.room && data.obstacles && sameBarriers(data.obstacles, previous.room.obstacles)
              ? { ...data, obstacles: previous.room.obstacles }
              : data,
          gameState: data.game_state,
          mySnakeId: snake?.id ?? null,
          myPreviousScore: score,
          myWasAlive: alive,
          error: changedState || changedRoster ? null : previous.error,
        });

        if (snake?.id && snake.id === previous.mySnakeId && previous.gameState === 'PLAYING') {
          const before = previous.room?.players.find((player) => player.id === snake.id)?.body[0];
          const head = snake.body[0];
          const points = score - previous.myPreviousScore;
          if (!alive && previous.myWasAlive) {
            soundManager.play('game_over');
          } else if (points > 0) {
            // Multiplayer awards 10 points for regular food and 20+ for items.
            soundManager.play(points > 10 ? 'eat_special' : 'eat_normal');
          } else if (before && head && (before.x !== head.x || before.y !== head.y)) {
            soundManager.playMoveTick();
          }
        }

        if (data.game_state === 'PLAYING' && changedState) {
          soundManager.play('game_start');
        }
      });

      gameAPI.onError((message) => {
        const errorMessage = (message.data as string) || '发生未知错误。';
        set({ error: errorMessage });
      });

      gameAPI.onConnectionStateChange((connected) => {
        if (connected) {
          set({ connected, error: null });
        } else {
          soundManager.setBackgroundMusicActive(false);
          set({ connected, error: '连接已断开，正在尝试重新连接...' });
        }
      });

      await gameAPI.connect(roomID, playerID, playerName);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      const message = error instanceof Error ? error.message : '连接服务器失败，请检查网络连接后重试。';
      set({ connected: false, error: message });
      throw new Error(message);
    }
  },

  disconnect: () => {
    gameAPI.disconnect();
    soundManager.setBackgroundMusicActive(false);
    set(initialState);
  },
}));
