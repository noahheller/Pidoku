import { vi } from 'vitest';
import { apiPuzzle, attempt } from '../api/testApi';
import { givens, solution } from '../board/testBoard';
import type { CoopBoard, CoopPuzzle, PartyMember, PartyState, RacePuzzle } from './api';
import type { PartyConnection } from './useParty';

/** For tests of a party being played: a race for two that has just started, unless the overrides say otherwise. */

export const START = new Date('2026-12-26T12:00:00Z');

export const member = (overrides: Partial<PartyMember> = {}): PartyMember => ({
  displayName: 'Ada',
  profileId: null,
  playerId: null,
  friend: false,
  you: true,
  host: true,
  solved: 0,
  filledPercent: 0,
  away: false,
  left: false,
  rank: null,
  finishedAt: null,
  totalMs: null,
  penaltyMs: 0,
  mistakes: 0,
  hintsUsed: 0,
  splits: [],
  placed: null,
  ...overrides,
});

export const party = (overrides: Partial<PartyState> = {}): PartyState => ({
  code: 'PARTY234',
  mode: 'race',
  status: 'running',
  member: true,
  host: true,
  difficulties: ['easy', 'hard'],
  shareCodes: [],
  createdAt: START.toISOString(),
  lobbyExpiresAt: null,
  startsAt: START.toISOString(),
  finishedAt: null,
  serverTime: START.toISOString(),
  pollAfterMs: 2_000,
  maxMembers: 8,
  members: [member(), member({ displayName: 'Bo', you: false, host: false })],
  board: null,
  teamMs: null,
  rematchCode: null,
  sharedNotes: false,
  ...overrides,
});

export const connection = (overrides: Partial<PartyConnection> = {}): PartyConnection => ({
  party: party(),
  error: null,
  reconnecting: false,
  offsetMs: 0,
  apply: vi.fn(),
  refresh: vi.fn(),
  setPoll: vi.fn(),
  ...overrides,
});

/** The test board (board/testBoard.ts) as the API sends it. */
const puzzle: RacePuzzle['puzzle'] = { ...apiPuzzle({ givens: [...givens], solution: [...solution] }), shareCode: null };

export const racePuzzle = (overrides: Partial<RacePuzzle> = {}): RacePuzzle => ({ position: 1, count: 2, puzzle, attempt: attempt({ startedAt: START.toISOString() }), ...overrides });

export const coopBoard = (overrides: Partial<CoopBoard> = {}): CoopBoard => ({ position: 1, values: [...givens], version: 1, completedAt: null, notes: null, notesVersion: 0, ...overrides });

export const coopPuzzle = (overrides: Partial<CoopPuzzle> = {}): CoopPuzzle => ({ position: 1, count: 2, puzzle, board: coopBoard(), startedAt: START.toISOString(), ...overrides });
