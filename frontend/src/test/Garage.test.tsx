import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { chooseLivery, getLivery } from '../utils/livery';

vi.mock('../components/Game/Showroom', () => ({
  default: ({ name, closeUp }: { name: string; closeUp: boolean }) => (
    <div data-testid="sculpture">{name} / {closeUp ? 'head' : 'body'}</div>
  ),
}));
vi.mock('../components/SinglePlayerGame', () => ({ SinglePlayerGame: () => null }));

const click = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('Garage', () => {
  afterEach(() => {
    cleanup();
    chooseLivery(0);
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('keeps the preview separate from the equipped paint until applied', async () => {
    render(<App />);
    const model = await screen.findByTestId('sculpture');
    click(/机甲工坊/);
    click(/极光黑/);
    click(/头甲特写/);
    expect(model).toHaveTextContent('极光黑 / head');
    expect(getLivery().name).toBe('熔岩白');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(model).toHaveTextContent('熔岩白 / body');
    click(/机甲工坊/);
    click(/星云紫/);
    click(/装备涂装/);
    expect(localStorage.getItem('snake_livery')).toBe('2');
    expect(model).toHaveTextContent('星云紫 / body');
    click(/下一款涂装/);
    expect(model).toHaveTextContent('熔岩白 / body');
  });

  it.each([
    [/快速开战/, 'classic'],
    [/极限挑战/, 'relay'],
  ] as const)('opens the requested solo mode from %s', async (name, mode) => {
    render(<App />);
    click(name);
    await waitFor(() => expect(window.location.search).toBe('?mode=' + mode));
    expect(window.location.pathname).toBe('/single-player');
  });
});
