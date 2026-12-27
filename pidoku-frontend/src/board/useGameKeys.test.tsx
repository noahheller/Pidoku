// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameAction } from '../game/game';
import { rulesFor } from '../game/rules';
import { pressDigit } from './testBoard';
import { useGameKeys } from './useGameKeys';

afterEach(cleanup);

describe('useGameKeys', () => {
  const listen = (active: boolean) => {
    const play = vi.fn<(action: GameAction) => void>();
    renderHook(() => useGameKeys(rulesFor(9), active, play));
    return play;
  };

  it("plays a key's move, and keeps the browser from acting on it too", () => {
    const play = listen(true);
    const down = createEvent.keyDown(window, { key: 'ArrowDown' });
    fireEvent(window, down);
    expect(play).toHaveBeenCalledExactlyOnceWith({ type: 'move', dRow: 1, dCol: 0 });
    expect(down.defaultPrevented).toBe(true);
  });

  it('leaves every other key to the browser', () => {
    const play = listen(true);
    const tab = createEvent.keyDown(window, { key: 'Tab' });
    fireEvent(window, tab);
    expect(play).not.toHaveBeenCalled();
    expect(tab.defaultPrevented).toBe(false);
  });

  it('does nothing while typing into a field, or while it is off', () => {
    const play = listen(true);
    render(<input aria-label="Name" />);
    fireEvent.keyDown(screen.getByRole('textbox'), { key: '1', code: 'Digit1' });
    expect(play).not.toHaveBeenCalled();
    cleanup();
    const off = listen(false);
    pressDigit(1);
    expect(off).not.toHaveBeenCalled();
  });
});
