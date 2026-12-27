import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchDailyOn, type DailyPuzzles } from '../api/client';
import { localDate } from '../game/daily';
import { DAILY_DIFFICULTIES } from '../game/difficulty';
import { loadDailies, saveDailies } from '../storage/storage';
import { fetchTodaysDailies, keepTomorrowsDailies } from './dailies';

vi.mock('../api/client', async (original) => ({ ...(await original<typeof import('../api/client')>()), fetchDailyOn: vi.fn() }));
vi.mock('../api/auth', () => ({ idToken: vi.fn(), existingIdToken: vi.fn() }));

const dailies = (date: string, count: number = DAILY_DIFFICULTIES.length): DailyPuzzles => ({
  date,
  puzzles: Array.from({ length: count }, (_, i) => ({
    id: `api-${date}-${i}`,
    name: 'Daily',
    difficulty: null,
    size: 9,
    givens: Array(81).fill(0),
    solution: null,
    score: null,
    hardestStrategy: null,
    dailyDate: date,
  })),
});

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  });
  vi.mocked(fetchDailyOn).mockReset().mockImplementation(async (date) => dailies(date));
});
afterEach(() => vi.unstubAllGlobals());

describe('fetchTodaysDailies', () => {
  it('keeps them for the next visit and forgets earlier days', async () => {
    saveDailies(dailies('2026-12-22'), '2026-12-22');
    saveDailies(dailies('2026-12-24'), '2026-12-22');
    expect(await fetchTodaysDailies('2026-12-23')).toEqual(dailies('2026-12-23'));
    expect(loadDailies('2026-12-23')).toEqual(dailies('2026-12-23'));
    expect(loadDailies('2026-12-24')).toEqual(dailies('2026-12-24'));
    expect(loadDailies('2026-12-22')).toBeNull();
  });

  it("doesn't keep a day that isn't complete yet", async () => {
    vi.mocked(fetchDailyOn).mockResolvedValue(dailies('2026-12-23', 2));
    expect((await fetchTodaysDailies('2026-12-23')).puzzles).toHaveLength(2);
    expect(loadDailies('2026-12-23')).toBeNull();
  });

  it('leaves the saved ones alone when the API fails', async () => {
    saveDailies(dailies('2026-12-23'), '2026-12-23');
    vi.mocked(fetchDailyOn).mockRejectedValue(new Error('down'));
    await expect(fetchTodaysDailies('2026-12-23')).rejects.toThrow('down');
    expect(loadDailies('2026-12-23')).toEqual(dailies('2026-12-23'));
  });
});

describe('keepTomorrowsDailies', () => {
  // Late in the player's day, tomorrow has begun at UTC+14 whatever zone the tests run in, up to UTC+13.
  const lateOn = (day: number) => new Date(2026, 11, day, 23, 30);

  it("fetches tomorrow's once, across a month's end too", async () => {
    await keepTomorrowsDailies(lateOn(31));
    await keepTomorrowsDailies(lateOn(31));
    expect(fetchDailyOn).toHaveBeenCalledExactlyOnceWith('2027-01-01');
    expect(loadDailies('2027-01-01')).toEqual(dailies('2027-01-01'));
  });

  it("doesn't ask before the date has begun anywhere", async () => {
    const opens = Date.parse('2026-12-24T00:00:00Z') - 14 * 60 * 60 * 1000;
    const before = new Date(opens - 1000);
    // In zones where it isn't the 23rd at that moment, "tomorrow" is another date.
    if (localDate(before) !== '2026-12-23') return;
    await keepTomorrowsDailies(before);
    expect(fetchDailyOn).not.toHaveBeenCalled();
    await keepTomorrowsDailies(new Date(opens));
    expect(fetchDailyOn).toHaveBeenCalledExactlyOnceWith('2026-12-24');
  });

  it('ignores a failure', async () => {
    vi.mocked(fetchDailyOn).mockRejectedValue(new Error('down'));
    await expect(keepTomorrowsDailies(lateOn(23))).resolves.toBeUndefined();
    expect(loadDailies('2026-12-24')).toBeNull();
  });
});

describe('loadDailies', () => {
  it("has nothing when what's stored isn't dailies", () => {
    for (const junk of ['{}', 'nope', '[null]', '[{"date":"2026-12-23","puzzles":[]}]', '[{"date":"2026-12-23","puzzles":[{}]}]']) {
      store.set('pidoku:dailies', junk);
      expect(loadDailies('2026-12-23')).toBeNull();
    }
  });
});
