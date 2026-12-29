// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { completeAttempt, fetchHint, saveProgress as uploadProgress, startAttempt, type Attempt } from '../api/attempts';
import { loadPendingCompletions } from '../api/completions';
import { flushEvents, recordEvent } from '../api/events';
import { ApiError } from '../api/http';
import { attempt } from '../api/testApi';
import { almostSolved, cellText, FIRST, givens, hintText, isDisabled, LAST, MIDDLE, pass, press, pressDigit, settle, showTab, solution, tapCell, topRowHint, write } from '../board/testBoard';
import type { Hint } from '../game/hints';
import type { PuzzleDef } from '../game/puzzleFile';
import { chooseCosmetic, reloadCosmetics, setSupporter } from '../player/cosmetics';
import { loadProgress, loadResult, saveResult } from '../storage/progress';
import { isTutorialSeen, markTutorialSeen } from '../tutorial/storage';
import { Game } from './Game';
import type { PlayOptions } from './opening';
import { Result } from './Result';

vi.mock('../api/attempts');
vi.mock('../api/events');
// The result has a page's worth of its own; here it only matters what the game tells it.
vi.mock('./Result', () => ({ Result: vi.fn(() => <p>The result</p>) }));

const NOW = new Date('2026-12-26T12:00:00Z');

const daily = (overrides: Partial<PuzzleDef> = {}) => almostSolved({ dailyDate: '2026-12-26', ...overrides });

const onExit = vi.fn();

/** Opens the puzzle, and lets the API answer. Returns how to leave it again. */
async function open(puzzle: PuzzleDef = almostSolved(), options: PlayOptions = {}, reactStrictMode = false) {
  const { unmount } = render(<Game puzzle={puzzle} onExit={onExit} {...options} />, { reactStrictMode });
  await settle();
  return unmount;
}

const time = () => screen.getByTitle('Time').textContent!.trim();
const penalty = () => screen.queryByTitle('Penalty')?.textContent ?? null;
const isOnBoard = () => screen.queryByRole('grid') !== null;

/** What the result was told, or null while it isn't shown. */
const result = () => (screen.queryByText('The result') ? vi.mocked(Result).mock.lastCall![0] : null);

/** Writes the three missing digits. */
async function solve() {
  write(FIRST, 6);
  write(MIDDLE, 5);
  write(LAST, 4);
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal('confirm', () => true);
  markTutorialSeen();
  vi.mocked(startAttempt).mockResolvedValue(attempt());
  vi.mocked(completeAttempt).mockImplementation(async (id, { activeMs = null }) => attempt({ id, completedAt: NOW.toISOString(), activeMs }));
  vi.mocked(uploadProgress).mockResolvedValue();
  vi.mocked(fetchHint).mockResolvedValue(topRowHint());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
  reloadCosmetics();
});

describe('the clock', () => {
  it('counts while the puzzle is on screen, and not while the tab is hidden', async () => {
    await open();
    await pass(3_400);
    expect(time()).toBe('0:03');
    showTab('hidden');
    await pass(60_000);
    expect(time()).toBe('0:03');
    showTab('visible');
    await pass(1_700);
    expect(time()).toBe('0:05');
  });

  it("doesn't start in a tab opened in the background", async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await open();
    await pass(5_000);
    expect(time()).toBe('0:00');
    showTab('visible');
    await pass(2_000);
    expect(time()).toBe('0:02');
  });

  it('keeps the time to the millisecond on leaving, and carries on from it', async () => {
    const leave = await open();
    await pass(1_730);
    leave();
    expect(loadProgress('ABCD2345')?.elapsedMs).toBe(1_730);
    await pass(60_000);
    await open();
    await pass(300);
    write(FIRST, 6);
    expect(time()).toBe('0:02');
    expect(loadProgress('ABCD2345')?.elapsedMs).toBe(2_030);
  });

  it('ends at the last digit, not at the last whole second', async () => {
    await open();
    await pass(1_500);
    write(FIRST, 6);
    await pass(750);
    write(MIDDLE, 5);
    await pass(333);
    write(LAST, 4);
    await pass(10_000);
    expect(completeAttempt).toHaveBeenCalledWith(77, expect.objectContaining({ activeMs: 2_583 }));
    expect(time()).toBe('0:02');
    expect(loadProgress('ABCD2345')).toMatchObject({ completed: true, elapsedMs: 2_583 });
  });
});

describe('opening a puzzle', () => {
  it('starts it at once', async () => {
    await open();
    expect(isOnBoard()).toBe(true);
    expect(vi.mocked(startAttempt).mock.calls).toEqual([[5, false]]);
    // Signed in by now, so events that waited for an account can go.
    expect(flushEvents).toHaveBeenCalled();
  });

  it('shows the tutorial first to someone new, and nothing starts until it is over', async () => {
    localStorage.clear();
    await open();
    expect(screen.getByRole('heading', { name: 'How to play' })).toBeTruthy();
    expect(startAttempt).not.toHaveBeenCalled();
    press('Skip');
    await settle();
    expect(isTutorialSeen()).toBe(true);
    expect(screen.getByRole('heading', { name: 'Easy' })).toBeTruthy();
    expect(startAttempt).toHaveBeenCalledOnce();
    expect(time()).toBe('0:00');
  });

  it.each([
    ['a daily', daily(), {}, /^Pidoku #\d+ · /],
    ['a challenge', almostSolved(), { timeToBeat: { name: 'Ada', elapsedMs: 90_000, penaltyMs: 12_000, friend: true } }, /^Challenge · ABCD2345$/],
  ])('waits for Start on %s: no board, no clock, nothing saved or sent', async (_, puzzle, options, about) => {
    await open(puzzle, options);
    await pass(30_000);
    expect(screen.getByText(about)).toBeTruthy();
    expect(isOnBoard()).toBe(false);
    pressDigit(6);
    expect(loadProgress(puzzle.id)).toBeNull();
    expect(startAttempt).not.toHaveBeenCalled();
    press('Start');
    await settle();
    expect(isOnBoard()).toBe(true);
    expect(startAttempt).toHaveBeenCalledOnce();
    await pass(2_000);
    expect(time()).toBe('0:02');
  });

  it('shows whose time there is to beat', async () => {
    await open(almostSolved(), { timeToBeat: { name: null, elapsedMs: 90_000, penaltyMs: 12_000, friend: true } });
    expect(screen.getByText(/solved this in/).textContent).toBe('A friend solved this in 1:30 +12s. Can you beat it?');
  });

  it('goes straight to the board of a daily already started', async () => {
    const leave = await open(daily());
    press('Start');
    write(FIRST, 6);
    leave();
    await open(daily());
    expect(cellText(FIRST)).toBe('6');
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
  });

  it('takes no notice of an attempt that starts once the player has left', async () => {
    let start: (started: Attempt) => void = () => undefined;
    vi.mocked(startAttempt).mockReturnValue(new Promise((resolve) => (start = resolve)));
    const leave = await open();
    leave();
    start(attempt());
    await settle();
    expect(flushEvents).not.toHaveBeenCalled();
  });

  it("restarts the server's clock for a puzzle played again, but only once", async () => {
    // React's StrictMode runs every effect twice in development: the second start carries on the first's attempt.
    await open(almostSolved(), { replay: true, notice: "You've played every easy puzzle." }, true);
    expect(vi.mocked(startAttempt).mock.calls).toEqual([
      [5, true],
      [5, false],
    ]);
    expect(screen.getByText("You've played every easy puzzle.")).toBeTruthy();
    press('Dismiss');
    expect(screen.queryByText("You've played every easy puzzle.")).toBeNull();
  });

  it("doesn't start a puzzle solved earlier: it shows the result kept then", async () => {
    const leave = await open();
    await solve();
    leave();
    saveResult('ABCD2345', { elapsedMs: 4_000, late: true });
    vi.clearAllMocks();
    await open();
    expect(startAttempt).not.toHaveBeenCalled();
    expect(result()).toMatchObject({ recorded: { status: 'recorded', elapsedMs: 4_000, late: true } });
  });

  it("isn't recorded for a puzzle that isn't from the API, and has no hints or penalties", async () => {
    await open(almostSolved({ apiId: undefined, shareCode: undefined }));
    write(FIRST, 2);
    expect(penalty()).toBeNull();
    expect(screen.getByTitle('Mistakes').textContent).toContain('1');
    expect(screen.queryByRole('button', { name: 'Hint' })).toBeNull();
    press('Erase');
    await solve();
    expect(startAttempt).not.toHaveBeenCalled();
    expect(completeAttempt).not.toHaveBeenCalled();
    expect(result()).toMatchObject({ recorded: { status: 'none' }, mistakes: 1, penaltyMs: 0 });
  });
});

describe('a solve', () => {
  it('is recorded with the grid, the mistakes and every digit, the last one included', async () => {
    await open();
    await pass(1_000);
    write(FIRST, 2);
    await pass(1_000);
    write(FIRST, 6);
    await pass(1_000);
    write(MIDDLE, 5);
    await pass(1_000);
    write(LAST, 4);
    expect(result()).toMatchObject({ recorded: { status: 'saving' }, elapsedMs: 4_000, mistakes: 1, penaltyMs: 12_000, autoNotesUsed: false, hintsUsed: 0 });
    await settle();
    expect(completeAttempt).toHaveBeenCalledExactlyOnceWith(77, {
      grid: solution,
      mistakes: 1,
      activeMs: 4_000,
      lateByMs: undefined,
      placements: [
        [1_000, FIRST, 2],
        [2_000, FIRST, 6],
        [3_000, MIDDLE, 5],
        [4_000, LAST, 4],
      ],
      hints: [],
    });
    expect(result()?.recorded).toEqual({ status: 'recorded', elapsedMs: 4_000, late: false });
    expect(loadResult('ABCD2345')).toEqual({ elapsedMs: 4_000, late: false });
  });

  it("uses the server's time only when it kept none of the game's", async () => {
    vi.mocked(completeAttempt).mockResolvedValue(attempt({ activeMs: null, elapsedMs: 9_000, late: true }));
    await open();
    await solve();
    expect(result()?.recorded).toEqual({ status: 'recorded', elapsedMs: 9_000, late: true });
  });

  it('is kept and sent later when the API cannot be reached', async () => {
    vi.mocked(completeAttempt).mockRejectedValue(new ApiError('Offline', null));
    await open();
    await solve();
    expect(result()?.recorded).toEqual({ status: 'unsent' });
    expect(loadPendingCompletions()).toMatchObject([{ attemptId: 77, grid: solution }]);
    expect(loadResult('ABCD2345')).toBeNull();
  });

  it('says so when the API refuses it', async () => {
    vi.mocked(completeAttempt).mockRejectedValue(new ApiError('Not the solution', 422));
    await open();
    await solve();
    expect(result()?.recorded).toEqual({ status: 'unrecorded', reason: 'rejected' });
    expect(loadPendingCompletions()).toEqual([]);
  });

  it('counts for nothing when the attempt never started, though the game plays the same', async () => {
    vi.mocked(startAttempt).mockRejectedValue(new ApiError('Offline', null));
    await open();
    await solve();
    expect(result()?.recorded).toEqual({ status: 'unrecorded', reason: 'not-started' });
    expect(completeAttempt).not.toHaveBeenCalled();
  });

  it('leaves nothing more to play: the keys and buttons do nothing', async () => {
    await open();
    await solve();
    write(FIRST, 2);
    expect(cellText(FIRST)).toBe('6');
    expect([isDisabled('Undo'), isDisabled('Erase'), isDisabled('Hint')]).toEqual([true, true, true]);
  });
});

describe('Restart', () => {
  it("starts over, with the server's clock too", async () => {
    await open();
    await pass(5_000);
    write(FIRST, 2);
    press('Restart');
    await settle();
    expect(vi.mocked(startAttempt).mock.calls).toEqual([
      [5, false],
      [5, true],
    ]);
    expect(time()).toBe('0:00');
    expect(cellText(FIRST)).toBe('empty');
    expect(penalty()).toBeNull();
    await pass(1_000);
    await solve();
    expect(completeAttempt).toHaveBeenCalledWith(
      77,
      expect.objectContaining({
        activeMs: 1_000,
        mistakes: 0,
        placements: [
          [1_000, FIRST, 6],
          [1_000, MIDDLE, 5],
          [1_000, LAST, 4],
        ],
      }),
    );
  });

  it("only clears the board of a daily: its time and mistakes carry on, as the server's do", async () => {
    await open(daily());
    press('Start');
    await settle();
    await pass(5_000);
    write(FIRST, 2);
    press('Restart');
    await pass(1_000);
    expect(time()).toBe('0:06');
    expect(cellText(FIRST)).toBe('empty');
    expect(penalty()).toContain('+12s');
    await solve();
    // The log carries on too, marked where the board was cleared (cell -1).
    expect(completeAttempt).toHaveBeenCalledWith(
      77,
      expect.objectContaining({
        activeMs: 6_000,
        mistakes: 1,
        placements: expect.arrayContaining([
          [5_000, FIRST, 2],
          [5_000, -1, 0],
          [6_000, LAST, 4],
        ]),
      }),
    );
  });

  it('plays a solved puzzle again from the start', async () => {
    await open();
    await pass(2_000);
    await solve();
    press('Restart');
    await settle();
    expect(result()).toBeNull();
    expect(time()).toBe('0:00');
    await pass(3_000);
    await solve();
    expect(completeAttempt).toHaveBeenCalledTimes(2);
    expect(completeAttempt).toHaveBeenLastCalledWith(77, expect.objectContaining({ activeMs: 3_000 }));
  });
});

describe('a game carried on from another device', () => {
  const played = { values: givens.with(FIRST, 6), notes: Array<number>(81).fill(0), mistakes: 2, activeMs: 65_000 };
  const onServer = (progressUpdatedAt: string) => vi.mocked(startAttempt).mockResolvedValue(attempt({ progress: played, progressUpdatedAt, hintsUsed: 1, hintPenaltyMs: 10_000 }));

  it('is picked up when it is newer than what this browser has', async () => {
    onServer('2026-12-26T11:59:00Z');
    await open();
    expect(screen.getByText('Carried on from where you left off on another device.')).toBeTruthy();
    expect(cellText(FIRST)).toBe('6');
    expect(time()).toBe('1:05');
    // Two mistakes (48 s) and a hint (10 s).
    expect(penalty()).toContain('+58s');
    await pass(1_000);
    write(MIDDLE, 5);
    write(LAST, 4);
    await settle();
    // The digit from the other device isn't one played here: the clock just picks up there (cell -1).
    expect(completeAttempt).toHaveBeenCalledWith(
      77,
      expect.objectContaining({
        activeMs: 66_000,
        placements: [
          [65_000, -1, 0],
          [66_000, MIDDLE, 5],
          [66_000, LAST, 4],
        ],
      }),
    );
  });

  it("doesn't replace moves made here since, but takes the hints it counted", async () => {
    const leave = await open();
    await pass(60_000);
    write(MIDDLE, 5);
    leave();
    onServer('2026-12-26T12:00:30Z');
    await open();
    expect(screen.queryByText(/another device/)).toBeNull();
    expect([cellText(FIRST), cellText(MIDDLE)]).toEqual(['empty', '5']);
    expect(penalty()).toContain('+10s');
  });

  it("isn't brought back into a puzzle being played again", async () => {
    onServer('2026-12-26T11:59:00Z');
    await open(almostSolved(), { replay: true });
    expect(screen.queryByText(/another device/)).toBeNull();
    expect(cellText(FIRST)).toBe('empty');
  });

  it('is no longer mentioned after a restart', async () => {
    onServer('2026-12-26T11:59:00Z');
    await open();
    press('Restart');
    await settle();
    expect(screen.queryByText(/another device/)).toBeNull();
    expect(cellText(FIRST)).toBe('empty');
  });
});

describe('saving the board to the server', () => {
  it('waits ten seconds after a move, and takes the moves made meanwhile along', async () => {
    await open();
    write(FIRST, 2);
    await pass(9_000);
    write(MIDDLE, 5);
    expect(uploadProgress).not.toHaveBeenCalled();
    await pass(1_000);
    expect(uploadProgress).toHaveBeenCalledExactlyOnceWith(
      77,
      { values: givens.with(FIRST, 2).with(MIDDLE, 5), notes: Array(81).fill(0), mistakes: 1, activeMs: expect.any(Number), autoNotesUsed: false },
      false,
    );
  });

  it('happens at once when the tab is hidden, in a request that outlives the page, and not again if nothing changed', async () => {
    await open();
    write(FIRST, 6);
    showTab('hidden');
    expect(uploadProgress).toHaveBeenCalledExactlyOnceWith(77, expect.objectContaining({ values: givens.with(FIRST, 6) }), true);
    showTab('visible');
    showTab('hidden');
    expect(uploadProgress).toHaveBeenCalledOnce();
  });

  it('happens on leaving the game', async () => {
    const leave = await open();
    write(FIRST, 6);
    leave();
    expect(uploadProgress).toHaveBeenCalledExactlyOnceWith(77, expect.objectContaining({ values: givens.with(FIRST, 6) }), true);
  });

  it('is tried again after a failure', async () => {
    vi.mocked(uploadProgress).mockRejectedValueOnce(new ApiError('Offline', null));
    const leave = await open();
    write(FIRST, 6);
    await pass(10_000);
    leave();
    expect(uploadProgress).toHaveBeenCalledTimes(2);
  });

  it("doesn't happen once it is solved, or before the attempt has started", async () => {
    const leave = await open();
    await solve();
    await pass(20_000);
    leave();
    vi.mocked(startAttempt).mockRejectedValue(new ApiError('Offline', null));
    const leaveOther = await open(almostSolved({ id: 'other' }));
    write(FIRST, 6);
    await pass(20_000);
    leaveOther();
    expect(uploadProgress).not.toHaveBeenCalled();
  });
});

describe('leaving a puzzle unfinished', () => {
  it('is counted once, with how far the player got', async () => {
    const leave = await open(daily());
    press('Start');
    await settle();
    await pass(5_000);
    write(FIRST, 2);
    window.dispatchEvent(new Event('pagehide'));
    leave();
    expect(recordEvent).toHaveBeenCalledExactlyOnceWith('abandoned', { puzzleId: 5, detail: { filled: 1, empty: 2, activeMs: 5_000, mistakes: 1, daily: true } }, true);
  });

  it("isn't counted within a few seconds, or once it is solved", async () => {
    const leave = await open();
    await pass(4_000);
    leave();
    const leaveSolved = await open();
    await pass(4_000);
    await solve();
    leaveSolved();
    expect(recordEvent).not.toHaveBeenCalled();
  });
});

describe('hints', () => {
  it("are asked for with the board, shown beside it, and add their time to the player's", async () => {
    await open();
    press('Hint');
    expect(isDisabled('Hint')).toBe(true);
    await settle();
    expect(isDisabled('Hint')).toBe(false);
    expect(fetchHint).toHaveBeenCalledExactlyOnceWith(77, { values: givens, notes: Array(81).fill(0) }, expect.anything());
    expect(hintText()).toContain('Step 1 of 3: Look at row 1.');
    expect(penalty()).toContain('+10s');
    vi.mocked(fetchHint).mockResolvedValue(topRowHint({ step: 3, cell: FIRST, digit: 6, strategy: 'HIDDEN_SINGLE_ROW', text: 'Only 6 fits.', hintsUsed: 2, hintPenaltyMs: 70_000 }));
    press('Hint');
    await settle();
    expect(hintText()).toContain('Step 3 of 3: Only 6 fits.');
    expect(cellText(FIRST)).toBe('empty, highlighted: fill this cell');
    expect(penalty()).toContain('+1:10');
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

  it('stay up while the player writes elsewhere, step aside for a wrong digit, and close', async () => {
    await open();
    press('Hint');
    await settle();
    write(MIDDLE, 5);
    expect(hintText()).toContain('Look at row 1.');
    write(LAST, 2);
    expect(hintText()).toBeNull();
    press('Erase');
    expect(hintText()).toContain('Look at row 1.');
    press('Close hint');
    expect(hintText()).toBeNull();
  });

  it('are still there after leaving the puzzle, until it is solved', async () => {
    const leave = await open();
    press('Hint');
    await settle();
    leave();
    const leaveAgain = await open();
    expect(hintText()).toContain('Look at row 1.');
    await solve();
    expect(hintText()).toBeNull();
    leaveAgain();
    expect(localStorage.getItem('pidoku:hint:ABCD2345')).toBeNull();
  });

  it('ask for wrong digits to be fixed first, until the board changes', async () => {
    await open();
    press('Hint');
    await settle();
    write(LAST, 2);
    press('Hint');
    await settle();
    expect(fetchHint).toHaveBeenCalledOnce();
    expect(hintText()).toContain('Fix the red digits first');
    press('Erase');
    // The hint they were following comes back.
    expect(hintText()).toContain('Look at row 1.');
  });

  it('come back once the reason there was no next one is closed', async () => {
    await open();
    press('Hint');
    await settle();
    vi.mocked(fetchHint).mockRejectedValue(new ApiError('The server is busy.', 503));
    press('Hint');
    await settle();
    expect(hintText()).toContain('The server is busy.');
    press('Close hint');
    expect(hintText()).toContain('Look at row 1.');
  });

  it('say why there was none, and can be asked for again', async () => {
    vi.mocked(fetchHint).mockRejectedValueOnce(new ApiError('There is nothing to hint at.', 409));
    await open();
    press('Hint');
    await settle();
    expect(hintText()).toContain('There is nothing to hint at.');
    press('Close hint');
    expect(hintText()).toBeNull();
    press('Hint');
    await settle();
    expect(hintText()).toContain('Look at row 1.');
  });

  it('wait for the attempt to start, and say so when it never did', async () => {
    let start: (started: Attempt) => void = () => undefined;
    vi.mocked(startAttempt).mockReturnValue(new Promise((resolve) => (start = resolve)));
    const leave = await open();
    press('Hint');
    await settle();
    expect(fetchHint).not.toHaveBeenCalled();
    start(attempt());
    await settle();
    expect(fetchHint).toHaveBeenCalledOnce();
    leave();
    localStorage.removeItem('pidoku:hint:ABCD2345');
    vi.mocked(startAttempt).mockRejectedValue(new ApiError('Offline', null));
    await open();
    press('Hint');
    await settle();
    expect(hintText()).toContain('Hints need the Pidoku server');
  });

  it('start again at the first step after a restart, whose attempt they go to', async () => {
    await open();
    press('Hint');
    await settle();
    vi.mocked(startAttempt).mockResolvedValue(attempt({ id: 78 }));
    press('Restart');
    expect(hintText()).toBeNull();
    press('Hint');
    await settle();
    expect(fetchHint).toHaveBeenLastCalledWith(78, expect.anything(), expect.anything());
  });

  it('are dropped when their answer comes after a restart: that board is gone', async () => {
    let answer: (hint: Hint) => void = () => undefined;
    vi.mocked(fetchHint).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await open();
    press('Hint');
    await settle();
    press('Restart');
    await settle();
    answer(topRowHint());
    await settle();
    expect(hintText()).toBeNull();
    expect(penalty()).toBeNull();
    expect(isDisabled('Hint')).toBe(false);
  });

  it('still cost their time on a daily when a restart came before the answer, as the server charged for them', async () => {
    vi.mocked(fetchHint).mockReturnValue(new Promise(() => {}));
    await open(daily());
    press('Start');
    await settle();
    press('Hint');
    await settle();
    vi.mocked(startAttempt).mockResolvedValue(attempt({ hintsUsed: 1, hintPenaltyMs: 10_000 }));
    press('Restart');
    await settle();
    expect(hintText()).toBeNull();
    expect(penalty()).toContain('+10s');
  });

  it("aren't asked for when the player restarts before the attempt has started: the new one would pay", async () => {
    let start: (started: Attempt) => void = () => undefined;
    vi.mocked(startAttempt).mockReturnValueOnce(new Promise((resolve) => (start = resolve)));
    await open();
    press('Hint');
    await settle();
    press('Restart');
    start(attempt());
    await settle();
    expect(fetchHint).not.toHaveBeenCalled();
    expect(hintText()).toBeNull();
    press('Hint');
    await settle();
    expect(fetchHint).toHaveBeenCalledOnce();
    expect(hintText()).toContain('Step 1 of 3');
  });

  it('use the attempt that did start when a restart never reached the server', async () => {
    await open();
    vi.mocked(startAttempt).mockRejectedValue(new ApiError('Offline', null));
    press('Restart');
    press('Hint');
    await settle();
    expect(fetchHint).toHaveBeenLastCalledWith(77, expect.anything(), expect.anything());
  });
});

describe("a supporter's celebration", () => {
  const pick = () => {
    setSupporter(true);
    chooseCosmetic('celebration', 'pi-cascade');
  };

  it('plays before the result', async () => {
    pick();
    await open();
    await solve();
    expect(screen.getByTestId('celebration')).toBeTruthy();
    expect(result()).toBeNull();
    await pass(2_400);
    expect(screen.queryByTestId('celebration')).toBeNull();
    expect(result()).not.toBeNull();
  });

  it('is skipped with reduced motion, and for a puzzle that was solved when opened', async () => {
    pick();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const leave = await open();
    await solve();
    expect(result()).not.toBeNull();
    leave();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    await open();
    expect(result()).not.toBeNull();
  });
});

describe('the page', () => {
  it('goes back to the puzzles, saying that the clock pauses only while it runs', async () => {
    await open();
    press('Back to puzzles, pausing your clock');
    expect(onExit).toHaveBeenCalledOnce();
    expect(screen.getByText(/pauses your clock/)).toBeTruthy();
    await solve();
    press('Back to puzzles');
    expect(onExit).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/pauses your clock/)).toBeNull();
  });

  it('remembers whether Notes was on', async () => {
    const leave = await open();
    press('Notes off');
    tapCell(FIRST);
    leave();
    await open();
    expect(screen.getByRole('button', { name: 'Notes on' })).toBeTruthy();
  });
});
