// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import { press, pressDigit, settle, tapCell } from '../board/testBoard';
import { completeCombo, fetchCombo, type ApiComboLesson, type ApiComboStage } from './api';
import { ComboPage } from './ComboPage';
import { lessonFor } from './lessons';

vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), fetchCombo: vi.fn(), completeCombo: vi.fn() }));

/** A technique's boards as a combo's stages, from its lesson: the example, then the boards to try. */
const stages = (strategy: string): ApiComboStage[] => {
  const lesson = lessonFor(strategy)!;
  return [lesson.example, ...lesson.practice].map(({ board, notes, solution, moves, step }) => ({ strategy, board, notes, solution, moves: moves as ApiComboStage['moves'], step }));
};

/** A combo made up of two lessons' boards. The API's own lead from one stage to the next; how the page goes is the same. */
const [example, ...practice] = stages('X_WING').map((first, i) => ({ first, then: stages('NAKED_SINGLE')[i] }));
const xWing: ApiComboLesson = { strategy: 'X_WING', tier: 'HARD', size: 9, example, practice };

const open = async (strategy = 'X_WING') => {
  render(
    <MemoryRouter initialEntries={[`/practice/combos/${strategy}`]}>
      <Routes>
        <Route path="/practice" element={<p>Every technique</p>} />
        <Route path="/practice/combos/:strategy" element={<ComboPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await settle();
};

const heading = (name: string) => screen.queryByRole('heading', { name });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.mocked(fetchCombo).mockResolvedValue(xWing);
  vi.mocked(completeCombo).mockResolvedValue();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('ComboPage', () => {
  it('shows the technique, then the single it leaves, on an example and three boards', async () => {
    await open();
    expect(heading('How it works')).toBeTruthy();
    expect(screen.getByLabelText('Step 1 of 5')).toBeTruthy();
    press('See one');
    expect(heading('An example')).toBeTruthy();
    expect(heading('1. The X-Wing')).toBeTruthy();
    expect(heading('2. The single it leaves')).toBeTruthy();
    press('Try for yourself');
    await settle();

    for (const [i, board] of xWing.practice.entries()) {
      const next = i < 2 ? 'Next board' : 'Finish';
      expect(heading(`Your turn (${i + 1} of 3)`)).toBeTruthy();
      expect(heading('1. Find the X-Wing')).toBeTruthy();
      press('Show me');
      await settle();
      expect(screen.getByText("Here's the X-Wing.")).toBeTruthy();
      expect(screen.queryByRole('button', { name: next })).toBeNull();

      press('Now find the single');
      await settle();
      expect(heading('2. Find the single it left')).toBeTruthy();
      expect(screen.queryByRole('button', { name: next })).toBeNull();
      const single = board.then.moves[0];
      if (!('cell' in single)) throw new Error('A single places a digit');
      tapCell(single.cell);
      pressDigit(single.digit);
      await settle();
      expect(completeCombo).not.toHaveBeenCalled();
      press(next);
      await settle();
    }

    expect(heading('Combo done')).toBeTruthy();
    expect(screen.queryByLabelText(/^Step /)).toBeNull();
    expect(completeCombo).toHaveBeenCalledExactlyOnceWith('X_WING');
  });

  it('opens the single at the top of the page, but leaves the player by the technique they found', async () => {
    await open();
    press('See one');
    press('Try for yourself');
    await settle();
    vi.mocked(window.scrollTo).mockClear();
    press('Show me');
    await settle();
    expect(window.scrollTo).not.toHaveBeenCalled();
    press('Now find the single');
    expect(window.scrollTo).toHaveBeenCalledOnce();
  });

  it('says what combos are to a player who is not a supporter', async () => {
    vi.mocked(fetchCombo).mockRejectedValue(new ApiError('For supporters', 403));
    await open();
    expect(heading('A lesson for supporters')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'The X-Wing lesson' }).getAttribute('href')).toBe('/practice/X_WING');
  });

  it('goes to Practice when there is no such combo, and offers a retry when it did not load', async () => {
    vi.mocked(fetchCombo).mockRejectedValue(new ApiError('Not found', 404));
    await open('HIDDEN_SINGLE_BOX');
    expect(screen.getByText('Every technique')).toBeTruthy();
    cleanup();
    vi.mocked(fetchCombo).mockRejectedValue(new ApiError('Down', 500));
    await open();
    vi.mocked(fetchCombo).mockResolvedValue(xWing);
    press('Retry');
    await settle();
    expect(heading('How it works')).toBeTruthy();
  });
});
