import { describe, expect, it } from 'vitest';
import solvePatternsSource from '../../../pidoku-engine/src/main/java/dev/noahheller/pidokuengine/comparison/SolvePatterns.java?raw';
import type { PlayerPatterns, TechniquePattern } from './api';
import {
  countedText,
  EARLY_SOLVES,
  earlyText,
  exampleLabel,
  heldUpInOrder,
  heldUpText,
  leftOutText,
  lessonLink,
  MIN_PUZZLES,
  MIN_TIMES,
  oneIn,
  techniques,
  viewOf,
  winsInOrder,
  winText,
} from './patterns';

function technique(strategy: string, change: Partial<TechniquePattern> = {}): TechniquePattern {
  return { strategy, times: 7, heldUp: 5, own: 1, puzzles: 4, elsewhere: 0.24, examples: [], ...change };
}

function patterns(change: Partial<PlayerPatterns> = {}): PlayerPatterns {
  return { counted: 20, notesUnknown: 0, unread: 0, enough: true, wins: [], heldUpBy: [], ...change };
}

describe('the evidence bar', () => {
  it("is the engine's", () => {
    expect(solvePatternsSource).toContain(`MIN_TIMES = ${MIN_TIMES};`);
    expect(solvePatternsSource).toContain(`MIN_PUZZLES = ${MIN_PUZZLES};`);
  });
});

describe('viewOf', () => {
  it('tells no solves from too few, and too few from nothing standing out', () => {
    expect(viewOf(patterns({ counted: 0, enough: false }))).toBe('none');
    expect(viewOf(patterns({ counted: 2, enough: false }))).toBe('early');
    // Solves there are, but none that can be counted: still too early, not "no solves".
    expect(viewOf(patterns({ counted: 0, notesUnknown: 12, enough: false }))).toBe('early');
    expect(viewOf(patterns({ counted: 0, unread: 3, enough: false }))).toBe('early');
    expect(viewOf(patterns())).toBe('clear');
  });

  it('tells wins alone from something holding them up', () => {
    const win = technique('NAKED_PAIR', { elsewhere: null });
    expect(viewOf(patterns({ wins: [win] }))).toBe('wins');
    expect(viewOf(patterns({ wins: [win], heldUpBy: [technique('X_WING')] }))).toBe('patterns');
    expect(viewOf(patterns({ heldUpBy: [technique('X_WING')] }))).toBe('patterns');
  });
});

describe('the wording', () => {
  it('gives the counts, then how others went', () => {
    expect(heldUpText(technique('NAKED_PAIR'))).toBe(
      'Naked pairs held you up at 5 of 7, across 4 puzzles. On puzzles like these, techniques about as hard or harder held you up about 1 time in 4.',
    );
    expect(heldUpText(technique('X_WING', { times: 6, heldUp: 6, elsewhere: 0 }))).toBe(
      'X-Wings held you up at all 6, across 4 puzzles. On puzzles like these, techniques about as hard or harder almost never held you up.',
    );
  });

  it('says what they got past on their own', () => {
    expect(winText(technique('NAKED_PAIR', { times: 10, own: 9, puzzles: 6 }))).toBe('You got past 9 of 10 on your own, across 6 puzzles.');
    expect(winText(technique('NAKED_PAIR', { times: 5, own: 5, puzzles: 3 }))).toBe('You got past all 5 on your own, across 3 puzzles.');
  });

  it('says when it goes by few solves, whatever it found', () => {
    const early = 'this is from 12 solves, so it may change as you solve more. Hard puzzles and up tell us the most.';
    expect(earlyText(patterns({ counted: 12, heldUpBy: [technique('NAKED_PAIR')] }))).toBe(early);
    expect(earlyText(patterns({ counted: 12, wins: [technique('NAKED_PAIR')] }))).toBe(early);
    expect(earlyText(patterns({ counted: 12 }))).toBe(early);
    expect(earlyText(patterns({ counted: EARLY_SOLVES - 1 }))).not.toBeNull();
    expect(earlyText(patterns({ counted: EARLY_SOLVES }))).toBeNull();
    // Too few to say anything: the page says that instead.
    expect(earlyText(patterns({ counted: 2, enough: false }))).toBeNull();
  });

  it('puts a rate in words, rounded to a simple fraction', () => {
    expect(oneIn(0.04)).toBe('almost never held you up');
    expect(oneIn(0.05)).toBe('held you up about 1 time in 10');
    expect(oneIn(0.21)).toBe('held you up about 1 time in 5');
    expect(oneIn(0.36)).toBe('held you up about 1 time in 3');
    expect(oneIn(0.5)).toBe('held you up about half the time');
    expect(oneIn(0.8)).toBe('held you up about 3 times in 4');
  });

  it('names more than one of a technique', () => {
    expect(techniques('INTERSECTION_REMOVAL')).toBe('intersection removals');
    expect(techniques('W_WING')).toBe('W-Wings');
  });

  it('says how many solves it went by, and which it left out and why', () => {
    expect(countedText(patterns())).toBe('From 20 solves kept in your account.');
    expect(countedText(patterns({ counted: 1 }))).toBe('From 1 solve kept in your account.');
    expect(leftOutText(patterns())).toEqual([]);
    expect(leftOutText(patterns({ notesUnknown: 12 }))).toEqual(["12 solves aren't counted: we don't know when you filled in notes on them, and that can look like being stuck."]);
    expect(leftOutText(patterns({ notesUnknown: 1, unread: 1 }))).toEqual([
      "1 solve isn't counted: we don't know when you filled in notes on it, and that can look like being stuck.",
      "1 of your oldest solves took too long to go through this time, so it isn't counted either.",
    ]);
  });

  it('labels an example by its difficulty and day', () => {
    expect(exampleLabel({ shareCode: 'ABC', difficulty: 'hard', completedAt: '2026-12-12T12:00:00Z' })).toMatch(/^Hard, .*12/);
  });
});

describe('the order', () => {
  it('puts the hardest win first', () => {
    expect(winsInOrder([technique('NAKED_PAIR'), technique('X_WING'), technique('HIDDEN_PAIR')]).map((t) => t.strategy)).toEqual(['X_WING', 'HIDDEN_PAIR', 'NAKED_PAIR']);
  });

  it('puts what holds them up most often first', () => {
    const list = [technique('X_WING', { times: 5, heldUp: 3 }), technique('HIDDEN_PAIR', { times: 5, heldUp: 4 }), technique('NAKED_PAIR', { times: 10, heldUp: 8 })];
    expect(heldUpInOrder(list).map((t) => t.strategy)).toEqual(['NAKED_PAIR', 'HIDDEN_PAIR', 'X_WING']);
  });
});

describe('lessonLink', () => {
  it('links the techniques that have a lesson, and only those', () => {
    expect(lessonLink('NAKED_PAIR')).toEqual({ to: '/practice/NAKED_PAIR', label: 'Practice naked pairs' });
    expect(lessonLink('NAKED_QUAD')).toBeNull();
  });
});
