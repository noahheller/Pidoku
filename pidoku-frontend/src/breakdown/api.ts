import { requestAsPlayer } from '../api/http';
import type { ExplainedMove } from '../game/hints';

/** A step of a puzzle's breakdown: the move, as a hint's last step shows it, and where it sits in the solve. */
export interface BreakdownStep extends ExplainedMove {
  /** Worth stopping at: an elimination, the single it opens up, a bottleneck or the hardest step. */
  key: boolean;
  /** Cells a single could fill at this point; 0 for an elimination. */
  options: number;
  /** The solver's candidates before the step (bit 1 << digit) when the step needs them; null when the digits alone show it. */
  notes: number[] | null;
}

/** How a puzzle the player has solved breaks down: the route the engine's human solver takes. */
export interface PuzzleBreakdown {
  shareCode: string;
  difficulty: string;
  size: number;
  givens: number[];
  /** The hardest technique it needs, e.g. X_WING. */
  hardestStrategy: string | null;
  stepCount: number;
  /** Steps taken when a single could fill a couple of cells at most. */
  bottlenecks: number;
  /** The techniques it needs and how often, cheapest first. */
  techniques: { strategy: string; tier: string; count: number }[];
  /** The index of the hardest step. */
  hardestStep: number;
  /** The player has a supporter badge, so `steps` is filled in. */
  supporter: boolean;
  /** Every step, in order; null without a supporter badge. */
  steps: BreakdownStep[] | null;
  /** The player's own solve set against the solver's, when there's a log of it; null otherwise. */
  yours: YourSolveBreakdown | null;
}

/** A digit the player wrote (or erased), and what the board needed for it then. */
export interface YourMove {
  /** The game clock (ms) when it went in. */
  t: number;
  cell: number;
  /** 0 for an erase. */
  digit: number;
  correct: boolean;
  /** For a correct digit, the technique that placed it (or the hardest needed to get there); for a wrong one, the move the board needed. Null if unknown, and for an erase. */
  strategy: string | null;
  /** A single placed it right away; otherwise `strategy` is what the solver needed first. */
  direct: boolean;
  /** Since the previous digit or erase. */
  thinkMs: number;
  /** For a correct digit new to the board, the single that filled its cell. */
  placedBy: string | null;
  /** The eliminations credited to this digit (one technique each): found on the way to it, carried on to later digits. */
  found: string[];
  /** For each of `found`, the candidates it removed: `check` has them set against the player's notes, as a lucky guess doesn't make it. */
  removed: { cell: number; digit: number }[][];
  /**
   * For a correct digit new to the board, the hint steps taken since the last one (a hint stays up
   * until it's used, so they go to the next right digit); else 0. Missing from an older API.
   */
  hintSteps?: number;
  /** For a digit, what the board offered just before it, on the board as the player had it; null for an erase or a digit written again. Missing from an older API. */
  before?: MoveContext | null;
  /** A direct digit no costlier than the cheapest single open: the easiest move there was. */
  cheapest?: boolean;
  /** For a correct digit, what the player's notes back up of it; null for anything else. Missing from an older API. */
  check?: MoveCheck | null;
  /** For a wrong digit, why it was wrong; null for anything else. Missing from an older API. */
  mistake?: MoveMistake | null;
}

/** What the player's notes back up of the eliminations credited to them: only one their notes show is theirs, as a lucky guess gets past it too. */
export interface MoveCheck {
  /** The eliminations their notes showed by this digit and hadn't at the one before. */
  credited: string[];
  /**
   * The digit's `strategy`, an elimination, when their notes still held something it rules out: they
   * guessed, or worked it out in their head. Null otherwise, and when there's no telling (no notes sent,
   * or none in those cells).
   */
  unshown: string | null;
  /**
   * For a digit that needed an elimination their notes don't show, the wrong digit they wrote in the
   * same cell last before it (one the board still allowed, so not a slip): a guess, then. Needs no notes.
   */
  tried: number | null;
}

/** Why a wrong digit was wrong, going by every digit on the board then. */
export interface MoveMistake {
  /** The board already held all the digit's copies, it still allowed it, or there's no telling (digits from another device aren't in the log). */
  why: 'slip' | 'guess' | 'unknown';
  /** For a slip, the row, column or box that held them. */
  clash: { type: 'row' | 'column' | 'box'; index: number } | null;
  /** For a guess, the player's own notes in the cell had ruled the digit out. */
  againstNotes: boolean;
}

/** What the board offered just before one of the player's moves. */
export interface MoveContext {
  /** The easiest move's technique; null when none makes progress. */
  easiest: string | null;
  /** The cell it fills, or null for an elimination. */
  cell: number | null;
  digit: number | null;
  /** How many cells a single could fill (0: the easiest move was an elimination). */
  options: number;
}

/** A move that answers a tip when the player tries it: a digit in a cell, or candidates taken out. */
export interface TipAnswer {
  cell: number | null;
  digit: number | null;
  eliminations: { cell: number; digit: number }[] | null;
}

/** What to look for where the player was stuck longest: the easiest move open just before a long think. */
export interface BreakdownTip {
  /** Index into `moves` of the digit the think came before: their own, the one a hint led to, or a wrong one. */
  move: number;
  /** The move fills the cell the player went on to fill, with its digit (never for a wrong digit). */
  sameCell: boolean;
  /** The move is easier than what the player's digit needed. */
  easier: boolean;
  /** The move, on the board as the player had it then (`notes` the candidates as they could have been, when it needs them). */
  step: BreakdownStep;
  /**
   * The solver's moves after `step`, up to the first that places a digit (each with `then` empty).
   * Unused here now: the server moves the tip on past what the notes show itself (`skipped`).
   */
  then: BreakdownTip[];
  /** The digits on the board then, to try the move on (with `step.notes`, or the digits alone when that's null). Missing from an older API. */
  board?: number[];
  /** Every move that counts as finding it: any single for a digit, every move of its technique for an elimination. */
  answers?: TipAnswer[];
  /** The solver's eliminations before this move that the player's notes already showed (0: the easiest move). Missing from an older API. */
  skipped?: number;
}

/** The player's solve set against the solver's: their longest think for anyone, every move for a supporter. */
export interface YourSolveBreakdown {
  /** Where the log came from: this browser, or a supporter's account. */
  source: 'device' | 'account';
  /** The log doesn't cover every cell: part of the solve was on another device. */
  partial: boolean;
  /** Every digit was analyzed in the time allowed. */
  complete: boolean;
  longestThink: { t: number; thinkMs: number; cell: number; strategy: string | null; direct: boolean } | null;
  /** Where the player got stuck: how often and the longest for anyone, every time for a supporter. Missing from an older API. */
  stuck?: StuckSummary;
  /** Null without a supporter badge. */
  moves: YourMove[] | null;
  /** When hint steps were taken; null without a supporter badge. */
  hints: number[] | null;
  /** At the longest stuck moments the player then found the way from; null without a supporter badge. */
  tips: BreakdownTip[] | null;
  /** Where the player filled in notes across the board, found in the notes sent, or earlier in those of a kept solve; null without a supporter badge, missing from an older API. */
  notesPasses?: NotesPass[] | null;
  /** The times of the moves they said they weren't stuck before: those just sent, or else the ones their account has. Null without a supporter badge, missing from an older API. */
  notStuck?: number[] | null;
  /** This is the solve their account keeps, `notStuck` included. Missing from an older API. */
  kept?: boolean;
  /** Whether it's known when they filled in notes across the board; if not, time spent on that can look like being stuck. Missing from an older API. */
  notesKnown?: boolean;
  /** The same as `tips` (at most three between them) for moments that ended in a hint or a wrong digit. Missing from an older API. */
  otherTips?: BreakdownTip[] | null;
}

/** Where the player got stuck, as the engine judges it (on their digits, never their notes). */
export interface StuckSummary {
  count: number;
  /** How many were where the singles had run out and the board needed an elimination. */
  eliminations: number;
  /** Null when they never got stuck. */
  longest: StuckMomentDto | null;
  /** Every one, longest first; null without a supporter badge. */
  moments: StuckMomentDto[] | null;
  /** A find this slow, a digit, counts as stuck: twice the player's usual and 30 s at least. Missing from an older API. */
  thresholdMs?: number;
}

/** A place the player got stuck. */
export interface StuckMomentDto {
  /** Index into `moves`: the digit, or for a guess the wrong digit. */
  move: number;
  t: number;
  cell: number;
  /** The think before it. */
  thinkMs: number;
  unstuck: 'found' | 'hint' | 'guess';
  /** The easiest move on the board then (by the digits and the eliminations credited so far); null if none. */
  wayOn: string | null;
  /** No single was open then: the board needed an elimination. */
  elimination: boolean;
  /** Digits found together, written in a quick run (1 but for such a find). Missing from an older API. */
  digits?: number;
}

/** A stretch with no digits in which the player put notes into at least half the empty cells: left out of their thinks. */
export interface NotesPass {
  /** Index into `moves` of the move it came before. */
  move: number;
  /** The game clock at its first note, and its last. */
  from: number;
  to: number;
}

/** What's sent of the player's own solve: as completions carry it. */
export interface SolveLogBody {
  placements: [number, number, number][];
  hints: number[];
  /** The player's notes as they changed, `[t, cell, mask]` (empty: they took none; missing: we can't tell). Sent for the breakdown only, never kept. */
  notes?: [number, number, number][];
}

/**
 * What the breakdown is sent: this browser's log of the solve, if it has one (else a supporter's
 * kept one is used), the times of moves the player says they weren't stuck before, and of any they
 * take back. Both are changes: a supporter's kept solve keeps them all, whichever device said them.
 */
export type CompareBody = Partial<SolveLogBody> & { notStuck?: number[]; takenBack?: number[] };

/**
 * How a puzzle breaks down: a summary for anyone who solved it, with every step for a supporter.
 * With `log` (this browser's record of the solve), `yours` sets it against the solver's; without
 * one, a supporter's comes from their account. An ApiError with status 403 until the player has
 * solved it.
 */
export async function fetchBreakdown(shareCode: string, signal?: AbortSignal, log?: CompareBody | null): Promise<PuzzleBreakdown> {
  const path = `/api/puzzles/${encodeURIComponent(shareCode)}/breakdown`;
  return requestAsPlayer<PuzzleBreakdown>(path, log ? { method: 'POST', body: log, signal } : { signal });
}
