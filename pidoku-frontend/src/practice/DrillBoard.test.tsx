// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cellText, FIRST, givens, isDisabled, press, pressDigit, settle, solution, tapCell, write } from '../board/testBoard';
import type { ExplainedMove } from '../game/hints';
import { DrillBoard } from './DrillBoard';

const move: ExplainedMove = { strategy: 'HIDDEN_SINGLE_BOX', units: [{ type: 'box', index: 0 }], pattern: [], blockers: [], cell: FIRST, digit: 6, eliminations: [], text: 'Only this cell takes the 6.' };

const grade = vi.fn<Parameters<typeof DrillBoard>[0]['grade']>();
const onFinished = vi.fn();

/** A board for finding a single: the digits of the test board, and no notes. */
const open = () =>
  render(
    <DrillBoard
      def={{ size: 9, board: [...givens], notes: givens.map(() => 0), solution: [...solution] }}
      strategy="HIDDEN_SINGLE_BOX"
      grade={grade}
      reveal={async () => move}
      hint={async () => move}
      onFinished={onFinished}
    />,
  );

beforeEach(() => {
  vi.useFakeTimers();
  grade.mockResolvedValue({ verdict: 'CORRECT', move });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('DrillBoard', () => {
  it('checks a digit instead of placing it, and shows the move once it is right', async () => {
    open();
    write(FIRST, 6);
    expect(cellText(FIRST)).toBe('empty');
    await settle();
    expect(grade).toHaveBeenCalledExactlyOnceWith({ kind: 'place', cell: FIRST, digit: 6 });
    expect(screen.getByText('Only this cell takes the 6.')).toBeTruthy();
    expect(cellText(FIRST)).toBe('6, highlighted: fill this cell');
    expect(onFinished).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('takes no more keys once it is done, or while an answer is being checked', async () => {
    open();
    write(FIRST, 6);
    pressDigit(6);
    await settle();
    pressDigit(6);
    await settle();
    expect(grade).toHaveBeenCalledOnce();
  });

  it('says why a digit was wrong, until the next key', async () => {
    grade.mockResolvedValue({ verdict: 'WRONG' });
    open();
    write(FIRST, 2);
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('That 2 can’t go there: row 1 already has a 2.');
    press('Notes off');
    expect(screen.queryByRole('alert')).toBeNull();
    // With Notes on a digit is a note, not an answer.
    tapCell(FIRST);
    pressDigit(6);
    expect(grade).toHaveBeenCalledOnce();
  });

  it('gives two hints, then the move', async () => {
    open();
    press('Hint');
    await settle();
    expect(screen.getByRole('status', { name: 'Hint' }).textContent).toContain('Hint 1 of 2');
    press('Hint');
    await settle();
    expect(isDisabled('Hint')).toBe(true);
    press('Show me');
    await settle();
    expect(screen.getByText('Only this cell takes the 6.')).toBeTruthy();
    expect(onFinished).toHaveBeenCalledExactlyOnceWith(false);
  });
});
