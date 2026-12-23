import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AchievementNotification } from '../components/Common/AchievementsPanel';
import { useSettingsStore } from '../store/settingsStore';

describe('AchievementNotification', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    useSettingsStore.setState(useSettingsStore.getInitialState());
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.useRealTimers();
  });

  it('displays toast on the very first achievement unlock and cleans up timers on unmount', () => {
    const { unmount } = render(<AchievementNotification />);

    act(() => {
      useSettingsStore.getState().updateAchievementState({ totalGamesPlayed: 1 });
    });

    expect(screen.getByText('成就解锁!')).toBeInTheDocument();
    expect(screen.getByText('初次尝试')).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
