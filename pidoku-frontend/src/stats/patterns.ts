import type { PatternExample, PlayerPatterns, TechniquePattern } from '../api/client';
import { capitalize } from '../game/format';
import { strategyName, techniqueRank } from '../game/strategies';
import { LESSON_TECHNIQUES, techniqueNoun } from '../practice/practice';

/**
 * The wording of "Your patterns" (`/me/patterns`): which techniques a supporter gets past on their
 * own and which keep holding them up, across the solves kept in their account. The server does the
 * judging (the engine's SolvePatterns) and only sends what it's sure of. The text says what
 * happened and offers a lesson; it never says what the player is or isn't good at.
 */

/** How often a technique has to come up, in how many puzzles, before anything is said about it. Mirrors the engine's SolvePatterns.MIN_TIMES and MIN_PUZZLES. */
export const MIN_TIMES = 5;
export const MIN_PUZZLES = 3;

/**
 * With fewer solves than this, what the page says is an early read. The engine's bar keeps wrong
 * advice rare however few there are, but only from about here does it start to find what really
 * holds a player up (SolvePatternsSimulationTest), so what it says first is likeliest to change.
 */
export const EARLY_SOLVES = 30;

/**
 * What the page has to say:
 * - `none`: no solves kept yet;
 * - `early`: solves, but not enough to tell anything;
 * - `clear`: enough, and nothing stands out either way;
 * - `wins`: only techniques they get past on their own;
 * - `patterns`: something keeps holding them up (and maybe wins).
 */
export type PatternsView = 'none' | 'early' | 'clear' | 'wins' | 'patterns';

export function viewOf(p: PlayerPatterns): PatternsView {
  if (p.counted + p.notesUnknown + p.unread === 0) return 'none';
  if (!p.enough) return 'early';
  if (p.heldUpBy.length > 0) return 'patterns';
  return p.wins.length > 0 ? 'wins' : 'clear';
}

/** More than one of a technique, inside a sentence: "naked pairs", "X-Wings". */
export function techniques(strategy: string): string {
  return `${techniqueNoun(strategyName(strategy) ?? strategy)}s`;
}

/** Wins, the hardest technique first. */
export function winsInOrder(wins: readonly TechniquePattern[]): TechniquePattern[] {
  return [...wins].sort((a, b) => techniqueRank(b.strategy) - techniqueRank(a.strategy));
}

/** What holds the player up, the most often first; between two alike, the one that came up more, then the easier. */
export function heldUpInOrder(heldUpBy: readonly TechniquePattern[]): TechniquePattern[] {
  const share = (t: TechniquePattern) => t.heldUp / t.times;
  return [...heldUpBy].sort((a, b) => share(b) - share(a) || b.times - a.times || techniqueRank(a.strategy) - techniqueRank(b.strategy));
}

/** "You got past 9 of 10 on your own, across 6 puzzles." */
export function winText(t: TechniquePattern): string {
  return `You got past ${t.own === t.times ? `all ${t.times}` : `${t.own} of ${t.times}`} on your own, across ${t.puzzles} puzzles.`;
}

/** "Naked pairs held you up at 5 of 7, across 4 puzzles." and what other techniques did. */
export function heldUpText(t: TechniquePattern): string {
  const lead = `${capitalize(techniques(t.strategy))} held you up at ${t.heldUp === t.times ? `all ${t.times}` : `${t.heldUp} of ${t.times}`}, across ${t.puzzles} puzzles.`;
  return t.elsewhere === null ? lead : `${lead} On puzzles like these, techniques about as hard or harder ${oneIn(t.elsewhere)}.`;
}

/** The fractions a rate is rounded to: exact enough, and nobody has to read a percentage of a dozen moments. */
const FRACTIONS: readonly [number, string][] = [
  [1 / 10, 'about 1 time in 10'],
  [1 / 5, 'about 1 time in 5'],
  [1 / 4, 'about 1 time in 4'],
  [1 / 3, 'about 1 time in 3'],
  [1 / 2, 'about half the time'],
  [2 / 3, 'about 2 times in 3'],
  [3 / 4, 'about 3 times in 4'],
];

/** How often something held the player up, in words: "held you up about 1 time in 4". Under 1 in 20, "almost never held you up". */
export function oneIn(rate: number): string {
  if (rate < 0.05) return 'almost never held you up';
  return `held you up ${FRACTIONS.reduce((best, f) => (Math.abs(f[0] - rate) < Math.abs(best[0] - rate) ? f : best))[1]}`;
}

/** The lesson and drills of a technique, or null when it has none. */
export function lessonLink(strategy: string): { to: string; label: string } | null {
  if (!LESSON_TECHNIQUES.some((t) => t.strategy === strategy)) return null;
  return { to: `/practice/${strategy}`, label: `Practice ${techniques(strategy)}` };
}

/** An example solve's link: "Hard, Dec 12". */
export function exampleLabel(example: PatternExample): string {
  return `${capitalize(example.difficulty)}, ${new Date(example.completedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

/** What the page went by: "From 24 solves kept in your account." */
export function countedText(p: PlayerPatterns): string {
  return p.counted === 1 ? 'From 1 solve kept in your account.' : `From ${p.counted} solves kept in your account.`;
}

/** Said above what the page found while it goes by few solves; null once there are enough, or when it says nothing yet. */
export function earlyText(p: PlayerPatterns): string | null {
  if (!p.enough || p.counted >= EARLY_SOLVES) return null;
  return `this is from ${p.counted} solves, so it may change as you solve more. Hard puzzles and up tell us the most.`;
}

/** Which solves aren't counted, and why: a sentence for each reason there is. */
export function leftOutText(p: PlayerPatterns): string[] {
  const lines: string[] = [];
  // Not "older": a new solve's notes times can be missing too (its notes stopped being recorded, or never reached the server).
  if (p.notesUnknown === 1) lines.push("1 solve isn't counted: we don't know when you filled in notes on it, and that can look like being stuck.");
  if (p.notesUnknown > 1) lines.push(`${p.notesUnknown} solves aren't counted: we don't know when you filled in notes on them, and that can look like being stuck.`);
  if (p.unread > 0) lines.push(`${p.unread === 1 ? '1 of your oldest solves took' : `${p.unread} of your oldest solves took`} too long to go through this time, so ${p.unread === 1 ? "it isn't" : "they aren't"} counted either.`);
  return lines;
}
