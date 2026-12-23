import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GameAPI } from './api';

class FakeWS {
  static OPEN = 1;
  static instances: FakeWS[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string | Blob }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  readyState = 1;
  close = vi.fn();
  send = vi.fn();

  constructor(readonly url: string) {
    FakeWS.instances.push(this);
  }

  state(id = 'room', player_id = 'p1') {
    this.onmessage?.({
      data: JSON.stringify({ type: 'GAME_STATE', data: { id, players: [{ player_id }], map_size: {x: 20, y: 20} } }),
    });
  }
}

describe('GameAPI WebSocket lifecycle', () => {
  let api: GameAPI;
  beforeEach(() => {
    api = new GameAPI();
    FakeWS.instances = [];
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeWS);
  });

  afterEach(() => {
    api.disconnect();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const join = async () => {
    const promise = api.connect('room', 'p1', '玩家');
    const ws = FakeWS.instances[0];
    ws.state();
    await promise;
    return ws;
  };

  it('waits for admission to the requested room, not just a socket upgrade', async () => {
    const connected = vi.fn();
    api.onConnectionStateChange(connected);
    const pending = api.connect('room', 'p1', '玩家 1');
    const ws = FakeWS.instances[0];
    expect(new URL(ws.url).searchParams.get('player_name')).toBe('玩家 1');
    ws.onopen?.();
    ws.state('wrong-room');
    ws.state('room', 'p2');
    await vi.advanceTimersByTimeAsync(0);
    expect(connected).toHaveBeenCalledTimes(0);
    ws.state();
    await pending;
    expect(connected).toHaveBeenCalledWith(true);
  });

  it('reports a rejected room without retrying indefinitely', async () => {
    const pending = api.connect('room', 'p1', '玩家');
    const ws = FakeWS.instances[0];
    ws.onmessage?.({ data: JSON.stringify({ type: 'ERROR', data: 'Failed to join room' }) });
    await expect(pending).rejects.toThrow('房间是否已满');
    ws.onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWS.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('settles a pending join on replacement, cancellation or timeout', async () => {
    const first = api.connect('room', 'p1', '玩家');
    const second = api.connect('room', 'p2', '玩家');
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeWS.instances[0].close).toHaveBeenCalled();
    api.disconnect();
    await expect(second).rejects.toMatchObject({ name: 'AbortError' });
    const timeout = expect(api.connect('room', 'p1', '玩家')).rejects.toThrow('超时');
    await vi.advanceTimersByTimeAsync(10_000);
    await timeout;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('discards a delayed Blob from a previous socket after joining a new room', async () => {
    const state = vi.fn();
    api.onGameState(state);
    const ws = await join();
    const delayed = new Blob();
    let finish!: (raw: string) => void;
    delayed.text = () => new Promise<string>((resolve) => { finish = resolve; });
    ws.onmessage?.({ data: delayed });
    await vi.advanceTimersByTimeAsync(0);

    const pending = api.connect('next', 'p1', '玩家');
    expect(ws.close).toHaveBeenCalled();
    FakeWS.instances[1].state('next');
    await pending;
    finish(JSON.stringify({ type: 'GAME_STATE', data: { id: 'room', players: [], map_size: {} } }));
    await vi.advanceTimersByTimeAsync(0);
    expect(state).toHaveBeenCalledTimes(2);
    expect(state.mock.lastCall?.[0].data.id).toBe('next');
  });

  it('sends heartbeats, extends the deadline on PONG and retries on silence', async () => {
    const ws = await join();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(ws.send).toHaveBeenCalledWith(JSON.stringify({ type: 'PING' }));
    ws.onmessage?.({data: '{"type":"PONG"}'});
    await vi.advanceTimersByTimeAsync(34_999);
    expect(ws.close).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(1_001);
    expect(ws.close).toHaveBeenCalledOnce();
    expect(FakeWS.instances).toHaveLength(2);
    api.disconnect();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('bounds retries even when every socket opens and immediately closes', async () => {
    const failed = vi.fn();
    api.onError(failed);
    const ws = await join();
    ws.onclose?.({ code: 1006 });
    for (let i = 0; i < 5; ++i) {
      await vi.advanceTimersByTimeAsync(1000 * 2 ** i);
      const retry = FakeWS.instances[i + 1];
      retry.onopen?.();
      retry.onclose?.({ code: 1006 });
    }
    expect(failed).toHaveBeenCalledWith({ type: 'ERROR', data: expect.stringContaining('自动重连失败') });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels scheduled reconnects on explicit disconnect', async () => {
    const ws = await join();
    ws.onclose?.({ code: 1006 });
    api.disconnect();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(FakeWS.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sends a session_token and preserves it across auto-reconnect retries', async () => {
    const ws = await join();
    const initialToken = new URL(ws.url).searchParams.get('session_token');
    expect(initialToken).toBeTruthy();

    ws.onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(FakeWS.instances).toHaveLength(2);
    expect(new URL(FakeWS.instances[1].url).searchParams.get('session_token')).toBe(initialToken);
  });

  it('maps hijack and mid-game join rejections to clear errors without retrying', async () => {
    const p1 = api.connect('room', 'p1', '玩家');
    FakeWS.instances[0].onmessage?.({
      data: JSON.stringify({ type: 'ERROR', data: 'Player ID is already in use' }),
    });
    await expect(p1).rejects.toThrow('已在房间中使用');

    const p2 = api.connect('room', 'p2', '玩家2');
    FakeWS.instances[1].onmessage?.({
      data: JSON.stringify({ type: 'ERROR', data: 'Game already in progress' }),
    });
    await expect(p2).rejects.toThrow('正在进行中');
  });
});
