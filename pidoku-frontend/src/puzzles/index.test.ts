import { describe, expect, it } from 'vitest';
import { bundledPuzzles } from '.';

describe('bundledPuzzles', () => {
  it('are all there, with names from their file names', () => {
    expect(bundledPuzzles.map((p) => p.name)).toEqual(['Trivial', 'Easy', 'Medium', 'Hard', 'Expert', 'Fiendish']);
  });

  it('have ids tied to their grid, so a regenerated file gets fresh progress', () => {
    const easy = bundledPuzzles.find((p) => p.name === 'Easy')!;
    expect(easy.id).toMatch(/^bundled-02-easy-[0-9a-z]+$/);
    expect(new Set(bundledPuzzles.map((p) => p.id)).size).toBe(bundledPuzzles.length);
  });
});
