import { describe, expect, it } from 'vitest';
import { clearSolves, FINISHED_MAX_AGE_MS, loadFinishedSolve, MAX_FINISHED, OPEN_MAX_AGE_MS, toDrop } from './solveHistory';

const now = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

describe('toDrop', () => {
  it('keeps the newest finished solves up to the cap', () => {
    const records = Array.from({ length: MAX_FINISHED + 2 }, (_, i) => ({ key: `P${i}`, finished: true, updatedAt: now - i * 1000 }));
    expect(toDrop(records, now)).toEqual([`P${MAX_FINISHED}`, `P${MAX_FINISHED + 1}`]);
  });

  it('drops old finished solves and abandoned ones', () => {
    const records = [
      { key: 'old', finished: true, updatedAt: now - FINISHED_MAX_AGE_MS - DAY },
      { key: 'recent', finished: true, updatedAt: now - DAY },
      { key: 'old:open', finished: false, updatedAt: now - OPEN_MAX_AGE_MS - DAY },
      { key: 'recent:open', finished: false, updatedAt: now - DAY },
    ];
    expect(toDrop(records, now)).toEqual(['old', 'old:open']);
  });
});

describe('without IndexedDB', () => {
  it('reads nothing and never throws', async () => {
    await expect(loadFinishedSolve('ABCDEFGH')).resolves.toBeNull();
    await expect(clearSolves()).resolves.toBeUndefined();
  });
});
