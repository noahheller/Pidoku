import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PuzzleDef } from '../game/puzzleFile';
import { saveProgress, saveResult } from '../storage/storage';
import { addRecent, localEntries, recentList, serverEntries, solvedFromServer, type RecentEntry } from './recent';

const puzzle = (id: string, dailyDate?: string): PuzzleDef => ({ id, name: id, difficulty: null, size: 9, givens: [], solution: null, score: null, hardestStrategy: null, ...(dailyDate ? { dailyDate } : {}) });
const entry = (id: string, lastPlayedAt: number, completed = false): RecentEntry => ({ puzzle: puzzle(id), completed, timeMs: null, penaltyMs: 0, autoNotesUsed: false, lastPlayedAt });
const ids = (entries: RecentEntry[]) => entries.map((e) => e.puzzle.id);

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    get length() {
      return store.size;
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
});

describe('addRecent', () => {
  it('adds a puzzle at the end, moving it there if it was already on the list', () => {
    const { list } = addRecent([puzzle('a'), puzzle('b')], puzzle('a'));
    expect(list.map((p) => p.id)).toEqual(['b', 'a']);
  });

  it('drops the oldest past the limit and says which', () => {
    const { list, dropped } = addRecent([puzzle('a'), puzzle('b'), puzzle('c')], puzzle('d'), 3);
    expect(list.map((p) => p.id)).toEqual(['b', 'c', 'd']);
    expect(dropped.map((p) => p.id)).toEqual(['a']);
  });
});

describe('localEntries', () => {
  it('leaves out puzzles never started, and takes a solve time from the result', () => {
    saveProgress('started', { values: [], notes: [], mistakes: 0, elapsedMs: 4_000, completed: false, savedAt: 50 });
    saveProgress('solved', { values: [], notes: [], mistakes: 0, elapsedMs: 9_000, completed: true, savedAt: 60 });
    saveResult('solved', { elapsedMs: 8_500, late: false });
    expect(localEntries([puzzle('opened'), puzzle('started'), puzzle('solved')])).toEqual([
      { puzzle: puzzle('started'), completed: false, timeMs: 4_000, penaltyMs: 0, autoNotesUsed: false, lastPlayedAt: 50 },
      { puzzle: puzzle('solved'), completed: true, timeMs: 8_500, penaltyMs: 0, autoNotesUsed: false, lastPlayedAt: 60 },
    ]);
  });

  it('adds the penalty for mistakes and hints on puzzles from the API only', () => {
    saveProgress('api', { values: [], notes: [], mistakes: 2, elapsedMs: 4_000, completed: false, hintPenaltyMs: 30_000, savedAt: 50 });
    saveProgress('local', { values: [], notes: [], mistakes: 2, elapsedMs: 4_000, completed: false, savedAt: 60 });
    expect(localEntries([{ ...puzzle('api'), apiId: 7 }, puzzle('local')]).map((e) => e.penaltyMs)).toEqual([78_000, 0]);
  });
});

describe('recentList', () => {
  it('puts unfinished puzzles first, each group newest first', () => {
    expect(ids(recentList(null, [entry('a', 1, true), entry('b', 2), entry('c', 3, true), entry('d', 4)]))).toEqual(['d', 'b', 'c', 'a']);
  });

  it("adds this browser's puzzles the server doesn't have, and keeps the newest", () => {
    const server = [entry('s1', 30), entry('s2', 10, true)];
    const local = [entry('s1', 5), entry('offline', 20, true), entry('old', 1, true)];
    expect(ids(recentList(server, local, 3))).toEqual(['s1', 'offline', 's2']);
  });

  it("keeps the list's order for puzzles without a time, newest played last", () => {
    expect(ids(recentList(null, [entry('a', 0), entry('b', 0)]))).toEqual(['b', 'a']);
  });
});

describe('solvedFromServer', () => {
  const apiPuzzle: PuzzleDef = { ...puzzle('api-ABC'), apiId: 7, givens: [3, 0], solution: [3, 1] };
  const [solved] = serverEntries([
    { puzzle: apiPuzzle, completed: true, timeMs: 61_000, mistakes: 2, penaltyMs: 78_000, autoNotesUsed: false, lastPlayedAt: '2026-12-15T10:00:00Z', hintsUsed: 1, hintPenaltyMs: 30_000, late: true },
  ]);

  it('saves a solve from another device (or a party race) as solved here, with its result', () => {
    expect(solvedFromServer(solved, null, 5)).toEqual({
      progress: { values: [3, 1], notes: [0, 0], mistakes: 2, elapsedMs: 61_000, completed: true, autoNotesUsed: false, hintsUsed: 1, hintPenaltyMs: 30_000, savedAt: 5 },
      result: { elapsedMs: 61_000, late: true },
    });
    // Played here but left unfinished: the solve wins.
    expect(solvedFromServer(solved, { values: [3, 0], notes: [0, 0], mistakes: 0, elapsedMs: 1, completed: false })?.progress.completed).toBe(true);
  });

  it('adds nothing for a puzzle solved here already, one not solved, or one not from the API', () => {
    expect(solvedFromServer(solved, { values: [3, 1], notes: [0, 0], mistakes: 0, elapsedMs: 1, completed: true })).toBeNull();
    const [unfinished] = serverEntries([{ puzzle: apiPuzzle, completed: false, timeMs: 5_000, mistakes: 0, penaltyMs: 0, autoNotesUsed: false, lastPlayedAt: '2026-12-15T10:00:00Z', hintsUsed: 0, hintPenaltyMs: 0, late: false }]);
    expect(solvedFromServer(unfinished, null)).toBeNull();
    expect(solvedFromServer(entry('local', 1, true), null)).toBeNull();
  });
});
