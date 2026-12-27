import { toPuzzleDef } from '../api/puzzles';
import { formatDate, nameOrAnonymous } from '../game/format';
import type { SavedProgress } from '../game/game';
import type { PuzzleDef } from '../game/puzzleFile';
import { EMPTY } from '../game/rules';
import { ordinal } from '../leaderboard/leaderboardStats';
import type { RecordedResult } from '../storage/progress';
import type { PartyAllowance, PartyMember, PartyState, RacePuzzle } from './api';

/** How many parties a week a player without a supporter badge may start (pidoku-api's PartyService.FREE_PARTIES). */
export const FREE_PARTIES = 3;
/** The rolling window that counts over, in days (PartyService.WINDOW). */
export const PARTY_WINDOW_DAYS = 7;
/** The most puzzles a party may have (PartyService.MAX_PUZZLES). */
export const MAX_PARTY_PUZZLES = 3;

/**
 * How far the server's clock is ahead of this device's, from a response that carried the server's
 * time: assumes it was read halfway through the round trip.
 */
export function serverOffsetMs(sentAt: number, receivedAt: number, serverTime: string): number {
  return Date.parse(serverTime) - (sentAt + receivedAt) / 2;
}

/** Whole seconds left until `at` on the server's clock, never below 0. */
export function secondsUntil(at: string, now: number, offsetMs: number): number {
  return Math.max(0, Math.ceil((Date.parse(at) - (now + offsetMs)) / 1000));
}

/** Milliseconds since `at` on the server's clock, never below 0: a race's clock. */
export function msSince(at: string, now: number, offsetMs: number): number {
  return Math.max(0, now + offsetMs - Date.parse(at));
}

/** How many of the cells empty at the start hold their solution's digit: a racer's progress. */
export function filledCorrectly(givens: readonly number[], solution: readonly number[], values: readonly number[]): number {
  let filled = 0;
  for (let i = 0; i < givens.length; i++) {
    if (givens[i] === EMPTY && values[i] !== EMPTY && values[i] === solution[i]) filled++;
  }
  return filled;
}

/** "2 of 3 parties left this week", "No parties left until Dec 14", or null for supporters. */
export function partiesLeftText(allowance: Pick<PartyAllowance, 'partiesLeft' | 'nextPartyAt'>): string | null {
  const { partiesLeft, nextPartyAt } = allowance;
  if (partiesLeft === null) return null;
  if (partiesLeft > 0) return `${partiesLeft} of ${FREE_PARTIES} free parties left this week`;
  return nextPartyAt ? `No free parties left until ${formatDate(nextPartyAt.slice(0, 10))}` : 'No free parties left this week';
}

/** How a member stands in a race, in a few words: "1st · 4:12", "Puzzle 2 · 40%", "Left", "Away". */
export function raceStanding(member: PartyMember, count: number): string {
  if (member.left) return 'Left';
  if (member.rank !== null) return ordinal(member.rank);
  const position = Math.min(member.solved + 1, count);
  const filled = member.filledPercent ?? 0;
  return count > 1 ? `Puzzle ${position} of ${count} · ${filled}%` : `${filled}%`;
}

/** How far along a racer is over the whole race, 0 to 100: each puzzle an equal share. */
export function raceProgress(member: Pick<PartyMember, 'solved' | 'filledPercent' | 'rank'>, count: number): number {
  if (member.rank !== null) return 100;
  if (count === 0) return 0;
  const current = Math.min(member.solved, count);
  const within = current < count ? (member.filledPercent ?? 0) / 100 : 0;
  return Math.round(((current + within) / count) * 100);
}

export function memberName(member: Pick<PartyMember, 'displayName' | 'you'>): string {
  const name = nameOrAnonymous(member.displayName);
  return member.you ? `${name} (you)` : name;
}

/** "Easy, Hard and Easy". */
export function puzzleList(party: Pick<PartyState, 'difficulties'>): string {
  const names = party.difficulties.map((d) => d[0].toUpperCase() + d.slice(1));
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** A party's link, to send to the people joining it. */
export function partyUrl(code: string, origin: string = window.location.origin): string {
  return `${origin}/r/${code}`;
}

/** This browser's key for a party's puzzle, 1 being the first. */
export function partyPuzzleId(code: string, position: number): string {
  return `party-${code}-${position}`;
}

/** A party puzzle as the game plays it: kept in this browser under the party, not its share code. */
export function partyPuzzleDef(code: string, position: number, puzzle: RacePuzzle['puzzle']): PuzzleDef {
  return { ...toPuzzleDef({ ...puzzle, shareCode: '' }, `Puzzle ${position}`), id: partyPuzzleId(code, position), shareCode: undefined };
}

/**
 * A race puzzle the player solved, as the puzzle itself would have it saved had they solved it on
 * its own: so opening it afterward (from Recent, or the results' links) shows the result and its
 * breakdown, not a fresh board. Its time is the race's for that puzzle. Null if they didn't solve it.
 */
export function carriedRaceSolve(local: SavedProgress | null, split: { elapsedMs: number } | undefined): { progress: SavedProgress; result: RecordedResult } | null {
  if (!local?.completed) return null;
  const elapsedMs = split?.elapsedMs ?? local.elapsedMs;
  return { progress: { ...local, elapsedMs }, result: { elapsedMs, late: false } };
}

/** What party codes are made of (pidoku-api's ShareCodeGenerator.ALPHABET and LENGTH). */
export const PARTY_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const PARTY_CODE_LENGTH = 8;
const CODE = new RegExp(`^[${PARTY_CODE_ALPHABET}]{${PARTY_CODE_LENGTH}}$`);

/**
 * A party code as typed or pasted: any case, with spaces or dashes, or the whole party link. Null
 * if it can't be one (party codes are 8 characters, without 0, 1, I, L or O).
 */
export function normalizePartyCode(input: string): string | null {
  const link = /\/r\/([^/?#\s]+)/.exec(input);
  const code = (link ? link[1] : input).replace(/[\s-]/g, '').toUpperCase();
  return CODE.test(code) ? code : null;
}
