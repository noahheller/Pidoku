// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { press, pressDigit, settle, tapCell } from '../board/testBoard';
import { completeLesson } from './api';
import { lessonFor } from './lessons';
import { LessonPage } from './LessonPage';

vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), completeLesson: vi.fn() }));

const open = async (strategy = 'HIDDEN_SINGLE_BOX') => {
  render(
    <MemoryRouter initialEntries={[`/practice/${strategy}`]}>
      <Routes>
        <Route path="/practice" element={<p>Every technique</p>} />
        <Route path="/practice/:strategy" element={<LessonPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await settle();
};

/** Gives up on the board on screen, which finishes it, and moves on. */
const skipBoard = async (next: 'Next board' | 'Finish') => {
  press('Show me');
  await settle();
  press(next);
  await settle();
};

const skipToTheEnd = async () => {
  press('See one');
  press('Try for yourself');
  await settle();
  await skipBoard('Next board');
  await skipBoard('Next board');
  await skipBoard('Finish');
};

const heading = (name: string) => screen.queryByRole('heading', { name });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.mocked(completeLesson).mockResolvedValue();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('LessonPage', () => {
  it('goes from what the technique is to an example, three boards to try, and its badge', async () => {
    await open();
    expect(heading('How it works')).toBeTruthy();
    expect(screen.getByLabelText('Step 1 of 5').textContent).toBe('1 / 5');
    press('See one');
    expect(heading('An example')).toBeTruthy();
    expect(screen.getByLabelText('Step 2 of 5')).toBeTruthy();
    press('Try for yourself');
    await settle();

    for (const [i, board] of lessonFor('HIDDEN_SINGLE_BOX')!.practice.entries()) {
      expect(heading(`Your turn (${i + 1} of 3)`)).toBeTruthy();
      expect(screen.getByLabelText(`Step ${i + 3} of 5`)).toBeTruthy();
      // The next board waits until this one is finished.
      const next = i < 2 ? 'Next board' : 'Finish';
      expect(screen.queryByRole('button', { name: next })).toBeNull();
      const move = board.moves[0];
      if (move.cell === undefined) throw new Error('A single places a digit');
      tapCell(move.cell);
      pressDigit(move.digit);
      await settle();
      expect(completeLesson).not.toHaveBeenCalled();
      press(next);
      await settle();
    }

    expect(heading('Lesson done')).toBeTruthy();
    expect(screen.queryByLabelText(/^Step /)).toBeNull();
    expect(completeLesson).toHaveBeenCalledExactlyOnceWith('HIDDEN_SINGLE_BOX');
    expect(screen.getByRole('link', { name: 'Drill' }).getAttribute('href')).toBe('/practice/HIDDEN_SINGLE_BOX/drill');
  });

  it('opens each step at the top of the page', async () => {
    await open();
    expect(window.scrollTo).not.toHaveBeenCalled();
    press('See one');
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
    press('Try for yourself');
    await settle();
    expect(window.scrollTo).toHaveBeenCalledTimes(2);
    // Finishing a board leaves the player by it, with why the move works.
    press('Show me');
    await settle();
    expect(window.scrollTo).toHaveBeenCalledTimes(2);
    press('Next board');
    expect(window.scrollTo).toHaveBeenCalledTimes(3);
  });

  it('keeps the drills locked until finishing the lesson is saved, and lets the player try again', async () => {
    vi.mocked(completeLesson).mockRejectedValueOnce(new Error('No connection'));
    await open();
    await skipToTheEnd();
    expect(screen.getByRole('alert').textContent).toContain('its drills are still locked. No connection');
    expect(screen.queryByRole('link', { name: 'Drill' })).toBeNull();
    press('Try again');
    await settle();
    expect(completeLesson).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('link', { name: 'Drill' })).toBeTruthy();
  });

  it('starts with where to look for a digit to place, as the board has no shading for it', async () => {
    await open();
    press('See one');
    press('Try for yourself');
    await settle();
    expect(screen.getByRole('status', { name: 'Hint' }).textContent).toContain('Hint 1 of 2');
    cleanup();
    await open('NAKED_PAIR');
    press('See one');
    press('Try for yourself');
    await settle();
    expect(screen.queryByRole('status', { name: 'Hint' })).toBeNull();
  });

  it('goes to Practice for a technique without a lesson', async () => {
    await open('NAKED_QUAD');
    expect(screen.getByText('Every technique')).toBeTruthy();
  });
});
