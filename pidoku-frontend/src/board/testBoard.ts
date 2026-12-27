import { act, fireEvent, screen } from '@testing-library/react';
import { vi } from 'vitest';
import type { Hint } from '../game/hints';
import type { PuzzleDef } from '../game/puzzleFile';

/**
 * For tests that play on a board: a puzzle three digits from solved, and what a player does with it. Time only
 * passes when a test says so (`vi.useFakeTimers()`), so a clock can be checked to the millisecond.
 */

export const solution: readonly number[] = ['629314155', '431525169', '551196342', '965241513', '213559416', '514163295', '345912651', '196435521', '152651934'].flatMap((row) => [...row].map(Number));

/** The empty cells, no two in the same row, column or box, with their digits: 6, 5 and 4. */
export const FIRST = 0;
export const MIDDLE = 40;
export const LAST = 80;

export const givens: readonly number[] = solution.map((digit, cell) => (cell === FIRST || cell === MIDDLE || cell === LAST ? 0 : digit));

/** An easy puzzle from the API, unless `overrides` says otherwise. */
export const almostSolved = (overrides: Partial<PuzzleDef> = {}): PuzzleDef => ({
  id: 'ABCD2345',
  name: 'Easy',
  difficulty: 'Easy',
  size: 9,
  givens: [...givens],
  solution: [...solution],
  score: 100,
  hardestStrategy: null,
  apiId: 5,
  shareCode: 'ABCD2345',
  ...overrides,
});

/** Lets this much time pass, and whatever was waiting for it happen. */
export const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

/** Lets answers from the API arrive, in no time. */
export const settle = () => pass(0);

const cells = () => document.querySelectorAll<HTMLElement>('[role="gridcell"]');

export const tapCell = (cell: number) => fireEvent.click(cells()[cell]);

/** Writes a digit with the keyboard. */
export const pressDigit = (digit: number) => fireEvent.keyDown(window, { key: String(digit), code: `Digit${digit}` });

export const write = (cell: number, digit: number) => {
  tapCell(cell);
  pressDigit(digit);
};

/** What a screen reader says of a cell, e.g. "6" or "empty, highlighted". */
export const cellText = (cell: number) => cells()[cell].getAttribute('aria-label')!.replace(/^Row \d, column \d: /, '');

export const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

export const isDisabled = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name }).disabled;

/** The hint, or why there wasn't one, as shown beside the board; null when neither is. */
export const hintText = () => screen.queryByRole('status', { name: 'Hint' })?.textContent ?? null;

/** The tab is hidden (another tab, a locked phone), or back. */
export const showTab = (visibility: DocumentVisibilityState) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visibility);
  fireEvent(document, new Event('visibilitychange'));
};

/** A first hint about the top row, where {@link FIRST} is. */
export const topRowHint = (overrides: Partial<Hint> = {}): Hint => ({ step: 1, units: [{ type: 'row', index: 0 }], hintsUsed: 1, hintPenaltyMs: 10_000, ...overrides });
