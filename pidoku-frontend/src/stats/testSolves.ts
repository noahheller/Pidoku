import type { DigitMove, DigitSolve, StatsSolve } from './api';

/** For a test that simulates many players: it takes seconds, and longer on a busy machine than Vitest's 5 s limit. */
export const SIMULATION = { timeout: 30_000 };

/** Made-up solves for the stats tests. */
export function solve(over: Partial<StatsSolve> = {}): StatsSolve {
  return {
    shareCode: 'ABCD2345',
    difficulty: 'easy',
    daily: false,
    random: true,
    race: false,
    completedAt: '2026-12-01T12:00:00Z',
    gameMs: 300_000,
    mistakePenaltyMs: 0,
    hintPenaltyMs: 0,
    mistakes: 0,
    hintsUsed: 0,
    autoNotes: false,
    digits: 45,
    counts: true,
    ...over,
  };
}

export function digitSolve(moves: DigitMove[], over: Partial<DigitSolve> = {}): DigitSolve {
  return { difficulty: 'easy', completedAt: '2026-12-01T12:00:00Z', size: 9, notesKnown: true, complete: true, moves, ...over };
}

/** A repeatable stream of numbers from 0 to 1. */
export function randoms(seed: number): () => number {
  let x = seed;
  return () => (x = (x * 48271) % 2147483647) / 2147483647;
}

/** One draw from a normal distribution. */
export function normal(random: () => number): number {
  return Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
}
