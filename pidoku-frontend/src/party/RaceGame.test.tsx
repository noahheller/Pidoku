// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { completeAttempt, fetchHint } from '../api/attempts';
import { ApiError } from '../api/http';
import { attempt } from '../api/testApi';
import { cellText, FIRST, givens, hintText, isDisabled, LAST, MIDDLE, pass, press, settle, showTab, solution, topRowHint, write } from '../board/testBoard';
import { fetchRacePuzzle, reportRaceProgress, type PartyMember } from './api';
import { RaceGame } from './RaceGame';
import { connection, member, party, racePuzzle, START } from './testParty';
import type { PartyConnection, PartyPoll } from './useParty';

vi.mock('../api/attempts');
vi.mock('./api');

const onLeave = vi.fn();

/** Opens the race as the player `me`, and lets the API answer. Returns how to leave the page again. */
async function open({ me = {}, connected = connection() }: { me?: Partial<PartyMember>; connected?: PartyConnection } = {}) {
  const { unmount } = render(<RaceGame party={party({ members: [member(me), member({ displayName: 'Bo', you: false, host: false })] })} connection={connected} onLeave={onLeave} />);
  await settle();
  return unmount;
}

const time = () => screen.getByTitle('Time on this puzzle').textContent!.trim();

/** Writes the three missing digits. */
async function solve() {
  write(FIRST, 6);
  write(MIDDLE, 5);
  write(LAST, 4);
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  vi.mocked(fetchRacePuzzle).mockResolvedValue(racePuzzle());
  vi.mocked(completeAttempt).mockResolvedValue(attempt());
  vi.mocked(fetchHint).mockResolvedValue(topRowHint());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('which puzzle a racer is on', () => {
  it('is the one after those they solved', async () => {
    vi.mocked(fetchRacePuzzle).mockResolvedValue(racePuzzle({ position: 2 }));
    await open({ me: { solved: 1 } });
    expect(fetchRacePuzzle).toHaveBeenCalledExactlyOnceWith('PARTY234', 2, expect.any(AbortSignal));
    expect(screen.getByRole('heading', { name: /Puzzle 2 of 2/ })).toBeTruthy();
  });

  it("is asked for again when this device's clock ran ahead of the start", async () => {
    vi.mocked(fetchRacePuzzle).mockRejectedValueOnce(new ApiError('Not yet', 425));
    await open();
    expect(screen.queryByRole('grid')).toBeNull();
    expect(screen.queryByText('Not yet')).toBeNull();
    await pass(1_000);
    expect(screen.getByRole('grid')).toBeTruthy();
  });

  it('can be tried again when it would not load', async () => {
    vi.mocked(fetchRacePuzzle).mockRejectedValueOnce(new ApiError('The server is busy.', 503));
    await open();
    expect(screen.getByText('The server is busy.')).toBeTruthy();
    press('Retry');
    await settle();
    expect(screen.getByRole('grid')).toBeTruthy();
  });

  it('is none once they have finished or left', async () => {
    const leave = await open({ me: { solved: 2, rank: 1, totalMs: 65_000 } });
    expect(screen.getByRole('status').textContent).toContain('You finished in 1:05.');
    leave();
    await open({ me: { left: true } });
    expect(screen.getByText(/You left this race/)).toBeTruthy();
    expect(fetchRacePuzzle).not.toHaveBeenCalled();
  });
});

describe('the race clock', () => {
  it("counts from the start on the server's clock, and never pauses", async () => {
    // The server is 5 s ahead of this device.
    await open({ connected: connection({ offsetMs: 5_000 }) });
    expect(time()).toBe('0:05');
    showTab('hidden');
    await pass(60_000);
    showTab('visible');
    expect(time()).toBe('1:05');
  });
});

describe('solving a race puzzle', () => {
  it('sends the grid and every digit, timed from the start, then asks how the race stands', async () => {
    const connected = connection();
    await open({ connected });
    await pass(1_500);
    write(FIRST, 2);
    await pass(500);
    write(FIRST, 6);
    await pass(250);
    write(MIDDLE, 5);
    write(LAST, 4);
    expect(connected.refresh).not.toHaveBeenCalled();
    await settle();
    expect(completeAttempt).toHaveBeenCalledExactlyOnceWith(77, {
      grid: solution,
      mistakes: 1,
      autoNotesUsed: false,
      placements: [
        [1_500, FIRST, 2],
        [2_000, FIRST, 6],
        [2_250, MIDDLE, 5],
        [2_250, LAST, 4],
      ],
      hints: [],
    });
    expect(connected.refresh).toHaveBeenCalledOnce();
  });

  it('can be sent again if it failed', async () => {
    vi.mocked(completeAttempt).mockRejectedValueOnce(new ApiError("Couldn't reach the server.", null));
    const connected = connection();
    await open({ connected });
    await solve();
    expect(screen.getByText("Couldn't reach the server.")).toBeTruthy();
    expect(connected.refresh).not.toHaveBeenCalled();
    press('Retry');
    await settle();
    expect(completeAttempt).toHaveBeenCalledTimes(2);
    expect(connected.refresh).toHaveBeenCalledOnce();
    expect(screen.queryByText("Couldn't reach the server.")).toBeNull();
  });
});

describe('a race in progress', () => {
  it('reports the right digits with every poll, until the board goes', async () => {
    const setPoll = vi.fn<PartyConnection['setPoll']>();
    const leave = await open({ connected: connection({ setPoll }) });
    write(FIRST, 6);
    write(MIDDLE, 2);
    const poll = setPoll.mock.lastCall![0] as PartyPoll;
    const { signal } = new AbortController();
    await poll('PARTY234', signal);
    expect(reportRaceProgress).toHaveBeenCalledExactlyOnceWith('PARTY234', 1, 1, signal);
    leave();
    expect(setPoll).toHaveBeenLastCalledWith(null);
  });

  it('is still there after a reload, and has no Restart', async () => {
    const leave = await open();
    write(FIRST, 6);
    leave();
    await open();
    expect(cellText(FIRST)).toBe('6');
    expect(screen.queryByRole('button', { name: 'Restart' })).toBeNull();
  });

  it('shows mistakes and what they add', async () => {
    await open();
    expect(screen.queryByTitle('Penalty')).toBeNull();
    write(FIRST, 2);
    expect(screen.getByTitle('Mistakes').textContent).toContain('1');
    expect(screen.getByTitle('Penalty').textContent).toBe('+12s added for mistakes and hints');
  });

  it('is only given up once the player says so', async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    await open();
    press('Give up');
    expect(onLeave).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    press('Give up');
    expect(onLeave).toHaveBeenCalledOnce();
  });
});

describe('hints in a race', () => {
  it("are asked for with the board, shown beside it, and timed on the race's clock", async () => {
    await open();
    await pass(3_000);
    press('Hint');
    expect(isDisabled('Hint')).toBe(true);
    await settle();
    expect(isDisabled('Hint')).toBe(false);
    expect(fetchHint).toHaveBeenCalledExactlyOnceWith(77, { values: givens, notes: Array(81).fill(0) }, expect.anything());
    expect(hintText()).toContain('Step 1 of 3: Look at row 1.');
    expect(screen.getByTitle('Penalty').textContent).toContain('+10s');
    await solve();
    expect(completeAttempt).toHaveBeenCalledWith(77, expect.objectContaining({ hints: [3_000] }));
  });

  it('go for good once acted on, even if the digit is undone', async () => {
    await open();
    press('Hint');
    await settle();
    write(FIRST, 6);
    expect(hintText()).toBeNull();
    press('Undo');
    expect(hintText()).toBeNull();
  });

  it('step aside for a wrong digit, and close', async () => {
    await open();
    press('Hint');
    await settle();
    write(LAST, 2);
    expect(hintText()).toBeNull();
    press('Hint');
    await settle();
    expect(fetchHint).toHaveBeenCalledOnce();
    expect(hintText()).toContain('Fix the red digits first');
    press('Erase');
    expect(hintText()).toContain('Look at row 1.');
    press('Close hint');
    expect(hintText()).toBeNull();
  });

  it('say why there was none', async () => {
    vi.mocked(fetchHint).mockRejectedValueOnce(new ApiError('There is nothing to hint at.', 409));
    await open();
    press('Hint');
    await settle();
    expect(hintText()).toContain('There is nothing to hint at.');
  });
});
