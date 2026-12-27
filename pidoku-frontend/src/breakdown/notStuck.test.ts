import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchBreakdown, type PuzzleBreakdown, type SolveLogBody, type YourSolveBreakdown } from '../api/client';
import { clearNotStuck, loadNotStuck, saveNotStuck } from '../storage/storage';
import { fetchMarkedBreakdown, markNotStuck, takeBackNotStuck } from './notStuck';

vi.mock('../api/client', async (original) => ({ ...(await original<typeof import('../api/client')>()), fetchBreakdown: vi.fn() }));
const fetched = vi.mocked(fetchBreakdown);

const CODE = 'ABCD2345';
const log: SolveLogBody = { placements: [[1_000, 2, 4]], hints: [] };
const answer = (yours: Partial<YourSolveBreakdown> | null) => ({ shareCode: CODE, yours }) as PuzzleBreakdown;
/** What was sent, call by call. */
const sent = () => fetched.mock.calls.map(([, , body]) => body ?? null);

let store: Map<string, string>;

beforeEach(() => {
  // Vitest runs these in Node, which has no localStorage.
  store = new Map();
  vi.stubGlobal('localStorage', {
    get length() {
      return store.size;
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  fetched.mockReset();
});

describe("the moves they weren't stuck before, in this browser", () => {
  it('keeps what is still to be sent apart, and reads what was saved before accounts kept them', () => {
    expect(loadNotStuck(CODE)).toBeNull();
    saveNotStuck(CODE, { times: [], add: [], back: [7] });
    expect(loadNotStuck(CODE)).toEqual({ times: [], add: [], back: [7] });
    saveNotStuck(CODE, { times: [], add: [], back: [] });
    expect(store.size).toBe(0);
    store.set(`pidoku:not-stuck:${CODE}`, '[5,"x",9]');
    expect(loadNotStuck(CODE)).toEqual({ times: [5, 9], add: [5, 9], back: [] });
    store.set(`pidoku:not-stuck:${CODE}`, '{"times":3}');
    expect(loadNotStuck(CODE)).toBeNull();
  });

  it('goes with the player when they sign out, and nothing else does', () => {
    saveNotStuck(CODE, { times: [1], add: [], back: [] });
    saveNotStuck('EFGH2345', { times: [], add: [], back: [2] });
    store.set('pidoku:other', '1');
    clearNotStuck();
    expect([...store.keys()]).toEqual(['pidoku:other']);
  });
});

describe('fetchMarkedBreakdown', () => {
  it("says nothing on a device that has nothing to say, and picks up the account's", async () => {
    fetched.mockResolvedValue(answer({ kept: true, notStuck: [1_000] }));
    await fetchMarkedBreakdown(CODE);
    await fetchMarkedBreakdown(CODE, undefined, log);
    expect(sent()).toEqual([null, log]);
    expect(loadNotStuck(CODE)).toEqual({ times: [1_000], add: [], back: [] });
  });

  it('sends what was said here until the account has it, and then goes by the account', async () => {
    saveNotStuck(CODE, { times: [1_000], add: [1_000], back: [] });
    fetched.mockResolvedValueOnce(answer({ kept: true, notStuck: [1_000] }));
    await fetchMarkedBreakdown(CODE, undefined, log);
    expect(sent()).toEqual([{ ...log, notStuck: [1_000] }]);
    // Put back on another device since: this one doesn't bring it back.
    fetched.mockResolvedValueOnce(answer({ kept: true, notStuck: [] }));
    await fetchMarkedBreakdown(CODE, undefined, log);
    expect(sent()[1]).toEqual(log);
    expect(loadNotStuck(CODE)).toBeNull();
  });

  it("keeps saying it for a solve the account doesn't keep", async () => {
    saveNotStuck(CODE, { times: [1_000], add: [1_000], back: [] });
    fetched.mockResolvedValue(answer({ kept: false, notStuck: [1_000] }));
    await fetchMarkedBreakdown(CODE, undefined, log);
    await fetchMarkedBreakdown(CODE, undefined, log);
    expect(sent()).toEqual([{ ...log, notStuck: [1_000] }, { ...log, notStuck: [1_000] }]);
  });

  it('says it again once the account no longer keeps the solve', async () => {
    saveNotStuck(CODE, { times: [1_000], add: [], back: [] });
    const without = answer({ kept: false, notStuck: [] });
    const withThem = answer({ kept: false, notStuck: [1_000] });
    fetched.mockResolvedValueOnce(without).mockResolvedValueOnce(withThem);
    expect(await fetchMarkedBreakdown(CODE, undefined, log)).toBe(withThem);
    expect(sent()).toEqual([log, { ...log, notStuck: [1_000] }]);
    expect(loadNotStuck(CODE)).toEqual({ times: [1_000], add: [1_000], back: [] });
  });

  it('leaves them alone with an older API, or no solve to compare', async () => {
    saveNotStuck(CODE, { times: [1_000], add: [1_000], back: [] });
    fetched.mockResolvedValueOnce(answer({})).mockResolvedValueOnce(answer(null));
    await fetchMarkedBreakdown(CODE, undefined, log);
    await fetchMarkedBreakdown(CODE);
    expect(loadNotStuck(CODE)).toEqual({ times: [1_000], add: [1_000], back: [] });
  });
});

describe('marking and taking back', () => {
  it('sends only what is new, never the marks already in the account', async () => {
    saveNotStuck(CODE, { times: [1], add: [], back: [] });
    fetched.mockResolvedValueOnce(answer({ kept: true, notStuck: [1, 2, 3] })).mockResolvedValueOnce(answer({ kept: true, notStuck: [3] }));
    await markNotStuck(CODE, 2, log);
    // 3 was marked on another device: this one learns of it.
    expect(loadNotStuck(CODE)).toEqual({ times: [1, 2, 3], add: [], back: [] });
    await takeBackNotStuck(CODE, [1, 2], null);
    expect(sent()).toEqual([{ ...log, notStuck: [2] }, { takenBack: [1, 2] }]);
    expect(loadNotStuck(CODE)).toEqual({ times: [3], add: [], back: [] });
  });

  it('takes nothing back from the account on behalf of a solve it does not keep', async () => {
    saveNotStuck(CODE, { times: [1], add: [1], back: [] });
    fetched.mockResolvedValue(answer({ kept: false, notStuck: [] }));
    await takeBackNotStuck(CODE, [1], log);
    // Nothing is left behind for whoever opens this puzzle next.
    expect(store.size).toBe(0);
    await fetchMarkedBreakdown(CODE);
    expect(sent()[1]).toBeNull();
  });

  it('sends one at a time, and an answer never settles what was said after its request', async () => {
    let release = () => {};
    fetched.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve(answer({ kept: true, notStuck: [1] })))));
    fetched.mockResolvedValueOnce(answer({ kept: true, notStuck: [1] })).mockRejectedValueOnce(new ApiError("Couldn't reach the Pidoku server.", null));
    // Marked, put back and marked again, faster than the first answer comes.
    const first = markNotStuck(CODE, 1, null);
    await vi.waitFor(() => expect(fetched).toHaveBeenCalledTimes(1));
    const second = takeBackNotStuck(CODE, [1], null);
    const third = markNotStuck(CODE, 1, null).catch(() => 'failed');
    release();
    await first;
    expect(loadNotStuck(CODE)).toEqual({ times: [1], add: [1], back: [] });
    await second;
    await third;
    // What was said last is what stands, whichever request carried it.
    expect(sent()).toEqual([{ notStuck: [1] }, { notStuck: [1] }, null]);
    expect(loadNotStuck(CODE)).toEqual({ times: [1], add: [], back: [] });
  });

  it("remembers what couldn't be sent, and sends it with what's said next", async () => {
    saveNotStuck(CODE, { times: [5], add: [], back: [] });
    fetched.mockRejectedValueOnce(new ApiError("Couldn't reach the Pidoku server.", null));
    await expect(takeBackNotStuck(CODE, [5], null)).rejects.toThrow();
    expect(loadNotStuck(CODE)).toEqual({ times: [], add: [], back: [5] });
    fetched.mockResolvedValueOnce(answer({ kept: true, notStuck: [7] }));
    await markNotStuck(CODE, 7, null);
    expect(sent()[1]).toEqual({ notStuck: [7], takenBack: [5] });
    expect(loadNotStuck(CODE)).toEqual({ times: [7], add: [], back: [] });
  });
});
