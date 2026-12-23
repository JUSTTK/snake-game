import type { Room, WebSocketMessage } from '../types/game';

const JOIN_TIMEOUT = 10_000;
const MAX_RETRIES = 5;
const MAX_PENDING_BLOBS = 16;

function generateSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function serverError(data: unknown): string {
  switch (data) {
    case 'Failed to join room':
      return '无法加入房间，请检查房间是否已满，或更换房间 ID。';
    case 'Player ID is already in use':
      return '该玩家 ID 已在房间中使用，请更换玩家 ID。';
    case 'Game already in progress':
      return '该房间对局正在进行中，请等待本局结束或更换房间 ID。';
    case 'Server room limit reached':
      return '服务器当前房间数已达上限，请稍后再试。';
    case 'At least two players are required':
      return '至少需要两名玩家才能开始对局。';
    case 'Please wait before changing game state':
      return '操作过快，请稍后重试。';
    default:
      return typeof data === 'string' && data ? data : '服务器返回了未知错误。';
  }
}

export class GameAPI {
  private ws: WebSocket | null = null;
  private gameStateCallback?: (message: WebSocketMessage) => void;
  private errorCallback?: (message: WebSocketMessage) => void;
  private connectionStateCallback?: (connected: boolean) => void;
  private rejectJoin?: (reason: Error) => void;
  private retryTimer?: number;
  private deadline?: number;
  private heartbeat?: number;

  private buildWebSocketUrl(
    roomID: string,
    playerID: string,
    playerName: string,
    sessionToken: string
  ): string {
    const configuredUrl = import.meta.env.VITE_WS_URL?.trim() || '/ws';
    const url = new URL(configuredUrl, window.location.href);
    if (url.protocol === 'http:') url.protocol = 'ws:';
    if (url.protocol === 'https:') url.protocol = 'wss:';
    url.searchParams.set('room_id', roomID);
    url.searchParams.set('player_id', playerID);
    url.searchParams.set('player_name', playerName);
    url.searchParams.set('session_token', sessionToken);
    return url.toString();
  }

  connect(roomID: string, playerID: string, playerName: string): Promise<void> {
    this.cancel();
    return new Promise((resolve, reject) => {
      const sessionToken = generateSessionToken();
      const url = this.buildWebSocketUrl(roomID, playerID, playerName, sessionToken);
      this.rejectJoin = reject;
      let retries = 0;

      const open = () => {
        let socket: WebSocket;
        try {
          socket = new WebSocket(url);
        } catch {
          this.fail('无法建立连接，请检查服务器地址。');
          return;
        }
        this.ws = socket;
        let joined = false;

        // A successful WebSocket upgrade can still be followed by a room
        // rejection. Retry only a previously admitted session.
        const close = (reason: string, retry = true) => {
          if (socket !== this.ws) return;
          this.releaseSocket();
          if (joined) this.connectionStateCallback?.(false);
          if (!retry || this.rejectJoin || retries >= MAX_RETRIES) {
            this.fail(retries >= MAX_RETRIES && retry ? '自动重连失败，请重新加入房间。' : reason);
            return;
          }
          this.retryTimer = window.setTimeout(open, 1000 * 2 ** retries++);
        };

        this.deadline = window.setTimeout(() => close('加入房间超时，请稍后重试。'), JOIN_TIMEOUT);
        socket.onerror = () => close('连接服务器失败，请检查网络连接后重试。');
        socket.onclose = (event) => close('连接已关闭，请重新加入房间。', event.code !== 1000);

        const refreshDeadline = () => {
          window.clearTimeout(this.deadline);
          this.deadline = window.setTimeout(() => close('服务器响应超时。'), 35_000);
        };

        const receive = (raw: string) => {
          if (socket !== this.ws) return;
          let message: WebSocketMessage;
          try {
            message = JSON.parse(raw);
          } catch {
            return;
          }
          if (joined) refreshDeadline();
          if (message?.type === 'ERROR') {
            const reason = serverError(message.data);
            if (!joined) close(reason, false);
            else this.errorCallback?.({ type: 'ERROR', data: reason });
            return;
          }
          if (message?.type !== 'GAME_STATE') return;
          const room = message.data as Room | undefined;
          if (room?.id !== roomID || !Array.isArray(room.players) || !room.map_size) return;
          if (!joined) {
            if (!room.players.some((snake) => snake.player_id === playerID)) return;
            joined = true;
            retries = 0;
            this.rejectJoin = undefined;
            refreshDeadline();
            this.heartbeat = window.setInterval(() => this.sendMessage('PING'), 30_000);
            resolve();
            this.connectionStateCallback?.(true);
          }
          this.gameStateCallback?.(message);
        };

        // Handle text frames synchronously when no Blob decode is pending so
        // ordinary ticks avoid per-frame Promise allocations, while keeping
        // bounded in-order decoding for Blob frames.
        let pendingBlobs = 0;
        let frames: Promise<void> | null = null;
        socket.onmessage = ({ data }) => {
          if (typeof data === 'string' && frames === null) {
            receive(data);
            return;
          }
          if (pendingBlobs >= MAX_PENDING_BLOBS) {
            return;
          }
          pendingBlobs++;
          const base = frames ?? Promise.resolve();
          const next = base
            .then(async () => {
              if (socket !== this.ws) return;
              receive(data instanceof Blob ? await data.text() : String(data));
            })
            .catch((error) => console.error('处理游戏消息失败', error))
            .finally(() => {
              pendingBlobs--;
              if (frames === next) frames = null;
            });
          frames = next;
        };
      };

      open();
    });
  }

  private fail(reason: string) {
    if (this.rejectJoin) {
      this.rejectJoin(new Error(reason));
      this.rejectJoin = undefined;
    } else {
      this.errorCallback?.({ type: 'ERROR', data: reason });
    }
  }

  private releaseSocket() {
    window.clearTimeout(this.deadline);
    window.clearInterval(this.heartbeat);
    if (!this.ws) return;
    const socket = this.ws;
    this.ws = null;
    socket.onopen = socket.onerror = socket.onclose = socket.onmessage = null;
    socket.close(1000);
  }

  private cancel() {
    window.clearTimeout(this.retryTimer);
    this.releaseSocket();
    this.rejectJoin?.(new DOMException('已取消加入房间。', 'AbortError'));
    this.rejectJoin = undefined;
  }

  disconnect() {
    this.cancel();
    this.connectionStateCallback?.(false);
  }

  sendMessage(type: string, data?: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, data }));
    }
  }

  onGameState(callback: (message: WebSocketMessage) => void) {
    this.gameStateCallback = callback;
  }

  onError(callback: (message: WebSocketMessage) => void) {
    this.errorCallback = callback;
  }

  onConnectionStateChange(callback: (connected: boolean) => void) {
    this.connectionStateCallback = callback;
  }
}

export const gameAPI = new GameAPI();
