// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import { cellText, FIRST, givens, LAST, pass, press, settle, write } from '../board/testBoard';
import { fetchCoopPuzzle, placeCoopDigit } from './api';
import { CoopGame } from './CoopGame';
import { connection, coopBoard, coopPuzzle, member, party, START } from './testParty';

vi.mock('./api');

const onLeave = vi.fn();

const team = (values = [...givens]) =>
  party({ mode: 'coop', board: coopBoard({ values }), members: [member({ mistakes: 1, penaltyMs: 12_000 }), member({ displayName: 'Bo', you: false, host: false, mistakes: 2, penaltyMs: 48_000 })] });

async function open(connected = connection()) {
  const view = render(<CoopGame party={team()} connection={connected} onLeave={onLeave} />);
  await settle();
  return view;
}

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  vi.mocked(fetchCoopPuzzle).mockResolvedValue(coopPuzzle());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('CoopGame', () => {
  it("shows the team's time, mistakes and penalties, and has no Hint or Restart", async () => {
    await open();
    await pass(65_000);
    expect(screen.getByRole('heading', { name: /Puzzle 1 of 2/ })).toBeTruthy();
    expect(screen.getByTitle('Team time').textContent).toContain('1:05');
    expect(screen.getByTitle('Team mistakes').textContent).toContain('3');
    expect(screen.getByTitle('Penalty').textContent).toBe("+1:00 added for the team's mistakes");
    expect(screen.queryByRole('button', { name: /Hint|Restart/ })).toBeNull();
  });

  it('sends a digit to the server, and shows the ones the others placed', async () => {
    vi.mocked(placeCoopDigit).mockResolvedValue({ correct: true, board: coopBoard({ values: givens.with(FIRST, 6) }), mistakes: 0 });
    const { rerender } = await open();
    write(FIRST, 6);
    await settle();
    expect(placeCoopDigit).toHaveBeenCalledExactlyOnceWith('PARTY234', 1, FIRST, 6);
    rerender(<CoopGame party={team(givens.with(FIRST, 6).with(LAST, 4))} connection={connection()} onLeave={onLeave} />);
    expect([cellText(FIRST), cellText(LAST)]).toEqual(['6', '4']);
  });

  it("takes a digit back off the board when it couldn't be sent", async () => {
    vi.mocked(placeCoopDigit).mockRejectedValue(new ApiError("Couldn't reach the server.", null));
    await open();
    write(FIRST, 6);
    expect(cellText(FIRST)).toBe('6');
    await settle();
    expect(cellText(FIRST)).toBe('empty');
    expect(screen.getByRole('alert').textContent).toBe("Couldn't reach the server. Your 6 wasn't placed.");
  });

  it('is only left once the player says so', async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    await open();
    press('Leave');
    expect(onLeave).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    press('Leave');
    expect(onLeave).toHaveBeenCalledOnce();
  });
});
