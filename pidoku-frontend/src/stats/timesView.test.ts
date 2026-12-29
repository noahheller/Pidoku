import { describe, expect, it } from 'vitest';
import { solve } from './testSolves';
import { frameText, timesView } from './timesView';
import { DEFAULT_TUNING } from './tuning';

const NOW = new Date('2026-12-23T12:00:00Z');

/** Solves a day apart, the last today, by how many minutes each took. */
const taking = (...minutes: number[]) =>
  minutes.map((m, i) => solve({ gameMs: m * 60_000, completedAt: new Date(NOW.getTime() - (minutes.length - 1 - i) * 24 * 60 * 60 * 1000).toISOString() }));

const all = { kind: 'total', tuning: DEFAULT_TUNING, frame: 'all', zoom: null, now: NOW } as const;

describe('timesView', () => {
  it('says the average over the solves shown, and since when', () => {
    expect(timesView(taking(3, 4, 8), all).summary).toBe('Your median is 4:00 over 3 solves.');
    expect(timesView(taking(3, 4, 8), { ...all, tuning: { ...DEFAULT_TUNING, average: 'mean' } }).summary).toBe('Your mean is 5:00 over 3 solves.');
    expect(timesView(taking(5), { ...all, frame: '30' }).summary).toBe('Your median is 5:00 over 1 solve in the last 30 days.');
    expect(frameText('365')).toBe('in the last year');
  });

  it('keeps to the time frame, and to the zoom within it', () => {
    const old = solve({ gameMs: 60_000, completedAt: '2026-01-01T12:00:00Z' });
    const view = timesView([old, ...taking(3, 4, 8)], { ...all, frame: '90' });
    expect(view.eligible).toBe(4);
    expect(view.points).toHaveLength(3);

    const [, second, third] = view.points.map((p) => Date.parse(p.solve.completedAt));
    const zoomed = timesView([old, ...taking(3, 4, 8)], { ...all, frame: '90', zoom: { from: second, to: third } });
    // The chart still gets every solve in the frame, to zoom back out to.
    expect(zoomed.points).toHaveLength(3);
    expect(zoomed.summary).toBe('Your median is 6:00 over 2 solves in this stretch.');
  });

  it('counts total times or raw ones', () => {
    const solves = [solve({ gameMs: 60_000, mistakePenaltyMs: 30_000 })];
    expect(timesView(solves, all).summary).toContain('1:30');
    expect(timesView(solves, { ...all, kind: 'raw' }).summary).toContain('1:00');
  });

  it('leaves out party races and outliers when asked, and says how many', () => {
    const races = taking(3, 4).map((s) => ({ ...s, race: true }));
    expect(timesView(races, all).eligible).toBe(2);
    expect(timesView(races, { ...all, tuning: { ...DEFAULT_TUNING, noRaces: true } }).eligible).toBe(0);

    const tuning = { ...DEFAULT_TUNING, outliers: 'tukey' } as const;
    const solves = taking(4, 5, 5, 6, 5, 6, 60);
    const view = timesView(solves, { ...all, tuning });
    expect(view.summary).toBe('Your median is 5:00 over 6 solves, with 1 left out.');
    // Zoomed in on the last two, it's still an outlier: that goes by all of them.
    const [from, to] = view.points.slice(-2).map((p) => Date.parse(p.solve.completedAt));
    expect(timesView(solves, { ...all, tuning, zoom: { from, to } }).summary).toBe('Your median is 6:00 over 1 solve in this stretch, with 1 left out.');
  });

  it('puts the average where it falls on the bars, on either axis', () => {
    const { spread } = timesView(taking(3, 4, 8), all);
    expect(spread?.averageMs).toBe(240_000);
    const [first, last] = [spread!.bins[0].from, spread!.bins.at(-1)!.to];
    expect(spread?.averageAt).toBeCloseTo((240_000 - first) / (last - first));
    const log = timesView(taking(3, 4, 8), { ...all, tuning: { ...DEFAULT_TUNING, log: true } }).spread!;
    const [from, to] = [Math.log(log.bins[0].from), Math.log(log.bins.at(-1)!.to)];
    expect(log.averageAt).toBeCloseTo((Math.log(240_000) - from) / (to - from));
  });
});
