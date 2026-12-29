import { describe, expect, it } from 'vitest';
import { capitalize, formatDay, formatPenalty, nameOrAnonymous } from './format';

describe('formatPenalty', () => {
  it('is empty for none, seconds under a minute, and minutes past that', () => {
    expect(formatPenalty(0)).toBe('');
    expect(formatPenalty(40_000)).toBe('+40s');
    expect(formatPenalty(90_000)).toBe('+1:30');
  });
});

describe('formatDay', () => {
  it('writes the day out, as the player would say it', () => {
    const noon = new Date(2026, 10, 17, 12);
    expect(formatDay(noon.toISOString())).toBe(noon.toLocaleDateString(undefined, { dateStyle: 'long' }));
  });
});

describe('capitalize', () => {
  it('upper-cases the first letter only', () => {
    expect(capitalize('hard')).toBe('Hard');
    expect(capitalize('tied with Bob')).toBe('Tied with Bob');
    expect(capitalize('')).toBe('');
  });
});

describe('nameOrAnonymous', () => {
  it('is Anonymous until the player picks a name', () => {
    expect(nameOrAnonymous('Ada')).toBe('Ada');
    expect(nameOrAnonymous(null)).toBe('Anonymous');
  });
});
