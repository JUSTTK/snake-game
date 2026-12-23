import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeAudio {
  static instances: FakeAudio[] = [];
  volume = 1;
  currentTime = 0;
  listeners: Record<string, Array<() => void>> = {};

  constructor(readonly src: string) {
    FakeAudio.instances.push(this);
  }

  addEventListener(event: string, cb: () => void) {
    this.listeners[event] = this.listeners[event] ?? [];
    this.listeners[event].push(cb);
  }

  play = vi.fn(() => Promise.resolve());
}

describe('SoundManager leak and playback guards', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    FakeAudio.instances = [];
    vi.stubGlobal('Audio', FakeAudio);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('does not leak duplicate music timers and resumes BGM after unmute', async () => {
    const { soundManager } = await import('../services/soundManager');

    soundManager.setEnabled(true);
    soundManager.setMusicEnabled(true);
    soundManager.setBackgroundMusicActive(true);
    expect(vi.getTimerCount()).toBe(1);

    // Calling setMusicEnabled(true) repeatedly must not spawn duplicate loops.
    soundManager.setMusicEnabled(true);
    soundManager.setMusicEnabled(true);
    expect(vi.getTimerCount()).toBe(1);

    // Muting stops the timer, and unmuting resumes without needing a game restart.
    soundManager.setMusicEnabled(false);
    expect(vi.getTimerCount()).toBe(0);

    soundManager.setMusicEnabled(true);
    expect(vi.getTimerCount()).toBe(1);

    soundManager.setEnabled(false);
    expect(vi.getTimerCount()).toBe(0);

    soundManager.setEnabled(true);
    expect(vi.getTimerCount()).toBe(1);

    soundManager.setBackgroundMusicActive(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('deduplicates concurrent initialize() calls', async () => {
    const { soundManager } = await import('../services/soundManager');
    const p1 = soundManager.initialize();
    const p2 = soundManager.initialize();

    expect(FakeAudio.instances).toHaveLength(4);
    for (const audio of FakeAudio.instances) {
      audio.listeners.canplaythrough?.forEach((cb) => cb());
    }
    await Promise.all([p1, p2]);
    expect(FakeAudio.instances).toHaveLength(4);
  });
});
