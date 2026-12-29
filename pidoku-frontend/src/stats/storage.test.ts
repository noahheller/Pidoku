import { describe, expect, it } from 'vitest';
import { stubLocalStorage } from '../storage/testStorage';
import { loadStatsFrame, loadStatsIncludeAssisted, loadStatsSource, loadStatsTime, saveStatsFrame, saveStatsIncludeAssisted, saveStatsSource, saveStatsTime } from './storage';

describe('the stats page\'s settings', () => {
  it("remembers the stats page's switches, counting all unassisted solves until changed", () => {
    const store = stubLocalStorage();
    expect(loadStatsSource()).toBe('all');
    expect(loadStatsIncludeAssisted()).toBe(false);
    saveStatsSource('random');
    saveStatsIncludeAssisted(true);
    expect(loadStatsSource()).toBe('random');
    expect(loadStatsIncludeAssisted()).toBe(true);
    expect([loadStatsTime(), loadStatsFrame()]).toEqual(['total', 'all']);
    saveStatsTime('raw');
    saveStatsFrame('90');
    expect([loadStatsTime(), loadStatsFrame()]).toEqual(['raw', '90']);
    store.set('pidoku:stats-frame', JSON.stringify('7'));
    expect(loadStatsFrame()).toBe('all');
    store.set('pidoku:stats-source', JSON.stringify('campaign'));
    expect(loadStatsSource()).toBe('all');
  });
});
