import { describe, expect, it } from 'vitest';
import shareCodeSource from '../../../pidoku-api/src/main/java/dev/noahheller/pidoku/pidokuapi/common/ShareCodeGenerator.java?raw';
import partyServiceSource from '../../../pidoku-api/src/main/java/dev/noahheller/pidoku/pidokuapi/party/PartyService.java?raw';
import type { PartyMember } from './api';
import {
  carriedRaceSolve,
  filledCorrectly,
  FREE_PARTIES,
  MAX_PARTY_PUZZLES,
  msSince,
  normalizePartyCode,
  PARTY_CODE_ALPHABET,
  PARTY_CODE_LENGTH,
  PARTY_WINDOW_DAYS,
  partiesLeftText,
  raceProgress,
  raceStanding,
  secondsUntil,
  serverOffsetMs,
} from './party';

describe('the limits mirror the API', () => {
  it('matches PartyService', () => {
    expect(partyServiceSource).toContain(`int FREE_PARTIES = ${FREE_PARTIES};`);
    expect(partyServiceSource).toContain(`WINDOW = Duration.ofDays(${PARTY_WINDOW_DAYS});`);
    expect(partyServiceSource).toContain(`int MAX_PUZZLES = ${MAX_PARTY_PUZZLES};`);
  });

  it('reads codes as ShareCodeGenerator makes them', () => {
    expect(shareCodeSource).toContain(`ALPHABET = "${PARTY_CODE_ALPHABET}";`);
    expect(shareCodeSource).toContain(`int LENGTH = ${PARTY_CODE_LENGTH};`);
  });
});

describe('the server clock', () => {
  it('takes the server time as read halfway through the round trip', () => {
    // Sent at 1000, back at 1200: the server said 10100 at 1100 here.
    expect(serverOffsetMs(1000, 1200, new Date(10_100).toISOString())).toBe(9000);
  });

  it('counts whole seconds down to a time on the server, stopping at 0', () => {
    const at = new Date(10_000).toISOString();
    expect(secondsUntil(at, 4_000, 1_000)).toBe(5);
    expect(secondsUntil(at, 4_100, 1_000)).toBe(5);
    expect(secondsUntil(at, 9_000, 1_000)).toBe(0);
    expect(secondsUntil(at, 20_000, 1_000)).toBe(0);
  });

  it('counts up from a time on the server', () => {
    expect(msSince(new Date(10_000).toISOString(), 12_000, 1_000)).toBe(3_000);
    expect(msSince(new Date(10_000).toISOString(), 5_000, 1_000)).toBe(0);
  });
});

describe('filledCorrectly', () => {
  it('counts the empty cells holding their solution digit', () => {
    const givens = [3, 0, 0, 0];
    const solution = [3, 1, 4, 1];
    expect(filledCorrectly(givens, solution, [3, 1, 9, 0])).toBe(1);
    expect(filledCorrectly(givens, solution, solution)).toBe(3);
  });
});

describe('partiesLeftText', () => {
  it('says how many are left, or when the next frees up', () => {
    expect(partiesLeftText({ partiesLeft: 2, nextPartyAt: null })).toBe(`2 of ${FREE_PARTIES} free parties left this week`);
    expect(partiesLeftText({ partiesLeft: 0, nextPartyAt: '2026-12-14T10:00:00Z' })).toMatch(/^No free parties left until .*14/);
    expect(partiesLeftText({ partiesLeft: null, nextPartyAt: null })).toBeNull();
  });
});

const member = (over: Partial<PartyMember>): PartyMember => ({
  displayName: 'Ada', profileId: null, playerId: null, friend: false, you: false, host: false,
  solved: 0, filledPercent: 0, away: false, left: false, rank: null, finishedAt: null, totalMs: null,
  penaltyMs: 0, mistakes: 0, hintsUsed: 0, splits: [], placed: null, ...over,
});

describe('race standings', () => {
  it('says where each racer is', () => {
    expect(raceStanding(member({ rank: 1 }), 2)).toBe('1st');
    expect(raceStanding(member({ left: true }), 2)).toBe('Left');
    expect(raceStanding(member({ solved: 1, filledPercent: 40 }), 2)).toBe('Puzzle 2 of 2 · 40%');
    expect(raceStanding(member({ filledPercent: 25 }), 1)).toBe('25%');
  });

  it('gives each puzzle an equal share of the bar', () => {
    expect(raceProgress(member({ solved: 1, filledPercent: 50 }), 2)).toBe(75);
    expect(raceProgress(member({ solved: 0, filledPercent: null }), 3)).toBe(0);
    expect(raceProgress(member({ solved: 2, rank: 1 }), 2)).toBe(100);
  });
});

describe('normalizePartyCode', () => {
  it('takes a code typed in any case, with spaces or dashes, or a pasted link', () => {
    expect(normalizePartyCode('7kq4m2xd')).toBe('7KQ4M2XD');
    expect(normalizePartyCode(' 7KQ4 M2XD ')).toBe('7KQ4M2XD');
    expect(normalizePartyCode('7KQ4-M2XD')).toBe('7KQ4M2XD');
    expect(normalizePartyCode('https://pidoku.app/r/7kq4m2xd')).toBe('7KQ4M2XD');
    expect(normalizePartyCode('https://pidoku.app/r/7KQ4M2XD?ref=share')).toBe('7KQ4M2XD');
  });

  it('refuses what can’t be a party code', () => {
    expect(normalizePartyCode('')).toBeNull();
    expect(normalizePartyCode('7KQ4M2X')).toBeNull();
    expect(normalizePartyCode('7KQ4M2XDD')).toBeNull();
    // 0, 1, I, L and O are never used.
    expect(normalizePartyCode('7KQ4M2X0')).toBeNull();
    expect(normalizePartyCode('7KQ4M2XL')).toBeNull();
  });
});

describe('carriedRaceSolve', () => {
  const solved = { values: [3, 1], notes: [0, 0], mistakes: 1, elapsedMs: 90_000, completed: true, hintsUsed: 2, hintPenaltyMs: 30_000 };

  it('files a solved race puzzle with the race’s time for it', () => {
    expect(carriedRaceSolve(solved, { elapsedMs: 84_000 })).toEqual({
      progress: { ...solved, elapsedMs: 84_000 },
      result: { elapsedMs: 84_000, late: false },
    });
    // Without the split (not in the results), the board's own clock.
    expect(carriedRaceSolve(solved, undefined)?.result.elapsedMs).toBe(90_000);
  });

  it('carries nothing over for a puzzle not solved', () => {
    expect(carriedRaceSolve(null, { elapsedMs: 1 })).toBeNull();
    expect(carriedRaceSolve({ ...solved, completed: false }, { elapsedMs: 1 })).toBeNull();
  });
});
