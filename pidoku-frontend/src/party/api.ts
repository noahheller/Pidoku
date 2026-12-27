import type { Attempt } from '../api/attempts';
import { requestAsPlayer } from '../api/http';
import type { ApiPuzzle } from '../api/puzzles';
import type { Difficulty } from '../game/difficulty';

/** How a party plays: each on their own board, fastest wins, or everyone on shared boards. */
export type PartyMode = 'race' | 'coop';
export type PartyStatus = 'lobby' | 'running' | 'finished' | 'cancelled';

/** How many more parties the player may host this week (pidoku-api's PartyResponses.Allowance). */
export interface PartyAllowance {
  freeParties: number;
  /** Null for supporters, who have no limit. */
  partiesLeft: number | null;
  /** When another frees up, once none are left (ISO timestamp). */
  nextPartyAt: string | null;
  /** Signed in with Google, which hosting needs. */
  google: boolean;
}

/** One puzzle of a member's race (pidoku-api's PartyResponses.Split). */
export interface PartySplit {
  position: number;
  elapsedMs: number;
  penaltyMs: number;
}

/** Someone in a party, as the player sees them (pidoku-api's PartyResponses.Member). */
export interface PartyMember {
  displayName: string | null;
  /** For their profile, if the player may open it. */
  profileId: number | null;
  /** For a friend request, if the player may send one. */
  playerId: number | null;
  friend: boolean;
  you: boolean;
  host: boolean;
  /** Puzzles solved (race). */
  solved: number;
  /** How much of the puzzle they're on is filled in correctly; null before the start. */
  filledPercent: number | null;
  /** Hasn't reported for a while during the race. */
  away: boolean;
  /** Gave up partway. */
  left: boolean;
  /** 1 for the fastest finisher; null until they finish. */
  rank: number | null;
  finishedAt: string | null;
  /** Start to last solve plus penalties; null until they finish. */
  totalMs: number | null;
  penaltyMs: number;
  mistakes: number;
  hintsUsed: number;
  splits: PartySplit[];
  /** Correct digits placed on the shared boards (co-op); null in a race. */
  placed: number | null;
}

/** A co-op party's shared board (pidoku-api's PartyResponses.CoopBoard). */
export interface CoopBoard {
  position: number;
  /** Everyone's correct digits so far, givens included; 0 for empty. */
  values: number[];
  /** Goes up with every digit placed. */
  version: number;
  completedAt: string | null;
  /** The team's notes when the party shares them (bit d: digit d penciled in); null otherwise. */
  notes: number[] | null;
  /** Goes up with every change to the shared notes. */
  notesVersion: number;
}

/** A change to one cell's shared notes (pidoku-api's PartyController.NoteChange): digits added and removed, as bitmasks. */
export interface NoteChange {
  cell: number;
  add: number;
  remove: number;
}

/** A party as the player sees it (pidoku-api's PartyResponses.PartyState). */
export interface PartyState {
  code: string;
  mode: PartyMode;
  status: PartyStatus;
  /** The player is in it. */
  member: boolean;
  /** The player is its host. */
  host: boolean;
  difficulties: Difficulty[];
  /** Its puzzles' share codes, once it's finished. */
  shareCodes: string[];
  createdAt: string;
  lobbyExpiresAt: string | null;
  /** When the boards show; null until the host starts. */
  startsAt: string | null;
  finishedAt: string | null;
  /** The server's clock, to count down to `startsAt` with. */
  serverTime: string;
  /** How long to wait before polling again; null once nothing will change. */
  pollAfterMs: number | null;
  maxMembers: number;
  members: PartyMember[];
  /** Co-op: the board being played. */
  board: CoopBoard | null;
  /** Co-op: the team's time with penalties, once every board is filled. */
  teamMs: number | null;
  /** A finished party's rematch, while it's open or running. */
  rematchCode: string | null;
  /** Co-op: the team shares one set of notes. */
  sharedNotes: boolean;
}

/** One of a race's puzzles, with the player's attempt at it (pidoku-api's PartyResponses.PartyPuzzle). */
export interface RacePuzzle {
  position: number;
  count: number;
  /** No share code until the party's finished. */
  puzzle: Omit<ApiPuzzle, 'shareCode'> & { shareCode: string | null };
  attempt: Attempt;
}

/** One of a co-op party's puzzles with its shared board (pidoku-api's PartyResponses.CoopPuzzle). */
export interface CoopPuzzle {
  position: number;
  count: number;
  puzzle: Omit<ApiPuzzle, 'shareCode'> & { shareCode: string | null };
  board: CoopBoard;
  /** When it opened (ISO timestamp). */
  startedAt: string;
}

/** What placing a digit on a shared board did (pidoku-api's PartyResponses.MoveResult). */
export interface CoopMoveResult {
  correct: boolean;
  board: CoopBoard;
  /** The player's wrong digits in this party so far. */
  mistakes: number;
}

/** How many more parties the player may host this week. */
export async function fetchPartyAllowance(signal?: AbortSignal): Promise<PartyAllowance> {
  return requestAsPlayer<PartyAllowance>('/api/parties/allowance', { signal });
}

/**
 * Opens a party with the player as host.
 *
 * @throws ApiError 403 without a Google sign-in, 429 (with `nextPartyAt`) once this week's are used
 */
export async function createParty(mode: PartyMode, difficulties: Difficulty[], sharedNotes = false): Promise<PartyState> {
  return requestAsPlayer<PartyState>('/api/parties', { method: 'POST', body: { mode, difficulties, sharedNotes } });
}

/**
 * Changes a lobby's mode and puzzles (host only).
 *
 * @throws ApiError 409 once it has started or closed
 */
export async function updatePartySettings(code: string, mode: PartyMode, difficulties: Difficulty[], sharedNotes = false): Promise<PartyState> {
  return requestAsPlayer<PartyState>(`/api/parties/${encodeURIComponent(code)}/settings`, { method: 'PUT', body: { mode, difficulties, sharedNotes } });
}

/**
 * Opens a rematch of a finished party (host only), or answers with the one already open.
 *
 * @throws ApiError 429 (with `nextPartyAt`) once the host's parties for the week are used
 */
export async function startRematch(code: string): Promise<PartyState> {
  return requestAsPlayer<PartyState>(`/api/parties/${encodeURIComponent(code)}/rematch`, { method: 'POST' });
}

/** The party as the player sees it. */
export async function fetchParty(code: string, signal?: AbortSignal): Promise<PartyState> {
  return requestAsPlayer<PartyState>(`/api/parties/${encodeURIComponent(code)}`, { signal });
}

/** Joins a party's lobby. */
export async function joinParty(code: string): Promise<PartyState> {
  return requestAsPlayer<PartyState>(`/api/parties/${encodeURIComponent(code)}/join`, { method: 'POST' });
}

/** Leaves a party: once it's started, that's giving up. */
export async function leaveParty(code: string): Promise<void> {
  await requestAsPlayer<void>(`/api/parties/${encodeURIComponent(code)}/leave`, { method: 'POST' });
}

/** Starts the party (host only). */
export async function startParty(code: string): Promise<PartyState> {
  return requestAsPlayer<PartyState>(`/api/parties/${encodeURIComponent(code)}/start`, { method: 'POST' });
}

/** One of a race's puzzles. @throws ApiError 425 (with `startsAt`) before the start */
export async function fetchRacePuzzle(code: string, position: number, signal?: AbortSignal): Promise<RacePuzzle> {
  return requestAsPlayer<RacePuzzle>(`/api/parties/${encodeURIComponent(code)}/puzzles/${position}`, { signal });
}

/** Reports how far the player has got in the race, answered with the party: a racer polls with this. */
export async function reportRaceProgress(code: string, position: number, filled: number, signal?: AbortSignal): Promise<PartyState> {
  return requestAsPlayer<PartyState>(`/api/parties/${encodeURIComponent(code)}/progress`, { method: 'PUT', body: { position, filled }, signal });
}

/** One of a co-op party's puzzles with its shared board. */
export async function fetchCoopPuzzle(code: string, position: number, signal?: AbortSignal): Promise<CoopPuzzle> {
  return requestAsPlayer<CoopPuzzle>(`/api/parties/${encodeURIComponent(code)}/boards/${position}`, { signal });
}

/** Places a digit on a co-op party's shared board. */
export async function placeCoopDigit(code: string, position: number, cell: number, digit: number): Promise<CoopMoveResult> {
  return requestAsPlayer<CoopMoveResult>(`/api/parties/${encodeURIComponent(code)}/boards/${position}/moves`, { method: 'POST', body: { cell, digit } });
}

/** Changes a co-op board's shared notes, answered with the board as it is now. */
export async function updateCoopNotes(code: string, position: number, changes: NoteChange[]): Promise<CoopBoard> {
  return requestAsPlayer<CoopBoard>(`/api/parties/${encodeURIComponent(code)}/boards/${position}/notes`, { method: 'POST', body: { changes } });
}
