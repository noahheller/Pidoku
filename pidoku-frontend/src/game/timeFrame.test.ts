import { describe, expect, it } from 'vitest';
import { inFrame, shownBy, zoomIn, zoomOut, zoomTo } from './timeFrame';

const NOW = new Date('2026-12-23T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
/** Ten solves, finished at 0, 10, … 90. */
const finished = Array.from({ length: 10 }, (_, i) => i * 10);

describe('the time frame', () => {
  it('goes back so many days from now', () => {
    const ago = (days: number) => NOW.getTime() - days * DAY;
    expect(inFrame(ago(30), '30', NOW)).toBe(true);
    expect(inFrame(ago(31), '30', NOW)).toBe(false);
    expect(inFrame(ago(31), '90', NOW)).toBe(true);
    expect(inFrame(ago(5000), 'all', NOW)).toBe(true);
  });
});

describe('the zoom', () => {
  it('shows everything until zoomed', () => {
    expect(shownBy(null, finished)).toEqual([0, 9]);
    expect(zoomTo([0, 9], finished)).toBeNull();
    expect(shownBy(null, [5])).toEqual([0, 0]);
  });

  it('shows the solves dragged over', () => {
    expect(shownBy(zoomTo([3, 5], finished), finished)).toEqual([3, 5]);
  });

  it('keeps to its dates when a filter changes the solves, and gives up when too few are left', () => {
    const zoom = zoomTo([3, 6], finished);
    expect(shownBy(zoom, [0, 30, 50, 90])).toEqual([1, 2]);
    expect(shownBy(zoom, [0, 50, 90])).toEqual([0, 2]);
    expect(shownBy(zoom, [0, 90])).toEqual([0, 1]);
  });

  it('halves around the solve picked out, or to the latest', () => {
    const shown = (picked: number | null) => shownBy(zoomIn([0, 9], picked, finished), finished);
    expect(shown(null)).toEqual([5, 9]);
    expect(shown(4)).toEqual([2, 6]);
    expect(shown(0)).toEqual([0, 4]);
    // Within what was already shown.
    expect(shownBy(zoomIn([2, 6], 2, finished), finished)).toEqual([2, 4]);
    // No further than two.
    expect(shownBy(zoomIn([2, 3], 2, finished), finished)).toEqual([2, 3]);
  });

  it('doubles again until everything is back', () => {
    expect(shownBy(zoomOut([4, 5], finished), finished)).toEqual([3, 6]);
    expect(shownBy(zoomOut([8, 9], finished), finished)).toEqual([6, 9]);
    expect(zoomOut([2, 6], finished)).toBeNull();
  });
});
