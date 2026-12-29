import { describe, expect, it } from 'vitest';
import { PI_DIGITS } from '../../game/rules';
import { piDigits, piWalk } from './piDigits';

describe('piDigits', () => {
  it('knows π, all the way to its thousandth decimal', () => {
    expect(piDigits(25)).toBe(PI_DIGITS.join(''));
    const thousand = piDigits(1001);
    expect(thousand).toHaveLength(1001);
    expect(thousand.endsWith('64201989')).toBe(true);
    // Where six nines come in a row.
    expect(thousand.indexOf('999999')).toBe(762);
  });

  it('gives a shorter run from a longer one, or none', () => {
    piDigits(500);
    expect(piDigits(3)).toBe('314');
    expect(piDigits(0)).toBe('');
  });
});

describe('piWalk', () => {
  it('takes a step per digit, each its own way', () => {
    const { points, box } = piWalk('05');
    expect(points).toHaveLength(3);
    // 0 is due east, and 5 straight back.
    expect(points[1][0]).toBeCloseTo(1);
    expect(points[1][1]).toBeCloseTo(0);
    expect(points[2][0]).toBeCloseTo(0);
    expect(box.width).toBe(1);
  });

  it('stays put with no digits', () => {
    expect(piWalk('')).toEqual({ points: [[0, 0]], box: { x: 0, y: 0, width: 0, height: 0 } });
  });
});
