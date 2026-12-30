import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoloDebrief } from '../components/Game/SoloDebrief';
import { advanceRound, createRound, type Round } from '../utils/singlePlayer';

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

function crash() {
  const initial = createRound(20, 20, 'orange');
  const next = advanceRound(initial, 'UP', 20, 20).round;
  const final = advanceRound(next, 'UP', 20, 20).round;
  return {
    round: advanceRound(final, 'UP', 20, 20).round,
    history: [initial, next, final],
    width: 20, height: 20, best: 9,
    onRestart: vi.fn(), onExit: vi.fn(), onSetup: vi.fn(),
  };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('solo debrief', () => {
  it('branches each practice turn from the same frame and keeps the official result intact', () => {
    const props = crash();
    const recorded = JSON.stringify(props);
    render(<SoloDebrief {...props} />);
    expect(screen.getByText('距纪录还差 9 分')).toBeVisible();
    click('碰撞复盘');
    expect(screen.queryByRole('button', { name: '向下' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('撞上障碍');
    click('向左');
    expect(screen.getByRole('status')).toHaveTextContent('向左 · 安全通过');
    click('向右');
    expect(screen.getByRole('status')).toHaveTextContent('向右 · 安全通过');
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(screen.getByRole('status')).toHaveTextContent('向上 · 撞上障碍');
    fireEvent.keyDown(window, { key: ' ' });
    expect(props.onRestart).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText('撞上障碍')).toBeVisible();
    expect(JSON.stringify(props)).toBe(recorded);
    click('再来一局');
    expect(props.onRestart).toHaveBeenCalledOnce();
  });

  it('keeps heat counts for the whole run even when the playback is truncated', () => {
    const visits = new Uint16Array(400);
    visits.set([2, 3, 1, 4, 2], 170);
    const props = crash();
    render(<SoloDebrief {...props} visits={visits} longest={17} />);
    expect(screen.getByText('17')).toBeVisible();
    click('轨迹热力图');
    expect(screen.getByText('探索了 5 格')).toBeVisible();
    expect(screen.getByText('共移动 11 步')).toBeVisible();
    expect(screen.getByText('单格最多经过 4 次')).toBeVisible();
    click('返回结算');
    click('调整配置');
    click('返回基地');
    expect(props.onSetup).toHaveBeenCalledOnce();
    expect(props.onExit).toHaveBeenCalledOnce();
  });

  it('lets the player scrub or replay before trying an earlier turn', () => {
    vi.useFakeTimers();
    render(<SoloDebrief {...crash()} />);
    click('碰撞复盘');
    click('回放轨迹');
    expect(screen.getByRole('slider')).toHaveValue('0');
    act(() => { vi.advanceTimersByTime(320); });
    expect(screen.getByRole('slider')).toHaveValue('1');
    click('向上');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole('slider')).toHaveValue('1');
    expect(screen.getByRole('status')).toHaveTextContent('安全通过');
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0' } });
    expect(screen.queryByRole('button', { name: '向左' })).not.toBeInTheDocument();
    click('回到最后一步');
    expect(screen.getByRole('status')).toHaveTextContent('原路线 · 撞上障碍');
  });

  it('respects the last relay step and never persists a practice score', () => {
    const seed = createRound(20, 20, 'orange', 'standard', 0, 'relay');
    const start: Round = {
      ...seed,
      relay: { ...seed.relay!, steps: 1 },
      food: { type: 'NORMAL', pos: { x: 11, y: 10 } },
    };
    const round = advanceRound(start, 'UP', 20, 20).round;
    const saved = localStorage.getItem('snakeRelay:standard');
    render(<SoloDebrief {...crash()} round={round} history={[start]} lastDirection="UP" />);
    expect(screen.getByText('步数耗尽')).toBeVisible();
    click('路线复盘');
    click('向右');
    expect(screen.getByRole('status')).toHaveTextContent('安全通过');
    click('向上');
    expect(screen.getByRole('status')).toHaveTextContent('步数耗尽');
    expect(localStorage.getItem('snakeRelay:standard')).toBe(saved);
  });
});
