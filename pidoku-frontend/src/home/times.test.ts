import { beforeEach, describe, expect, it } from 'vitest';
import type { SavedProgress } from '../game/game';
import type { PuzzleDef } from '../game/puzzleFile';
import { saveResult } from '../storage/progress';
import { stubLocalStorage } from '../storage/testStorage';
import type { YourSolve } from './api';
import { solvedMs } from './times';

const offline: PuzzleDef = { id: 'p', name: 'p', difficulty: null, size: 9, givens: [], solution: null, score: null, hardestStrategy: null };
const puzzle: PuzzleDef = { ...offline, apiId: 7 };
const saved = (overrides: Partial<SavedProgress> = {}): SavedProgress => ({ values: [], notes: [], mistakes: 0, elapsedMs: 60_000, completed: true, ...overrides });
const yours: YourSolve = { elapsedMs: 200_000, mistakes: 2, hintsUsed: 1, hintPenaltyMs: 10_000, autoNotesUsed: false, late: false };

beforeEach(() => {
  stubLocalStorage();
});

describe('solvedMs', () => {
  it('is the time alone without mistakes or hints', () => {
    expect(solvedMs(puzzle, saved(), null)).toBe(60_000);
  });

  it('adds the penalties for mistakes and hints', () => {
    expect(solvedMs(puzzle, saved({ mistakes: 2 }), null)).toBe(108_000);
    expect(solvedMs(puzzle, saved({ hintPenaltyMs: 30_000 }), null)).toBe(90_000);
    expect(solvedMs(puzzle, saved({ mistakes: 2, hintPenaltyMs: 30_000 }), null)).toBe(138_000);
  });

  it('goes by the time the server recorded, when this browser has it', () => {
    saveResult('p', { elapsedMs: 58_000, late: false });
    expect(solvedMs(puzzle, saved({ mistakes: 1 }), null)).toBe(70_000);
  });

  it('adds nothing to an offline puzzle, which is never ranked', () => {
    expect(solvedMs(offline, saved({ mistakes: 2 }), undefined)).toBe(60_000);
  });

  it('includes the penalties of a solve on another device, even with an unfinished board here', () => {
    expect(solvedMs(puzzle, null, yours)).toBe(258_000);
    expect(solvedMs(puzzle, saved({ completed: false }), yours)).toBe(258_000);
  });

  it('is null for a puzzle not solved', () => {
    expect(solvedMs(puzzle, null, null)).toBeNull();
    expect(solvedMs(puzzle, saved({ completed: false }), undefined)).toBeNull();
  });
});
