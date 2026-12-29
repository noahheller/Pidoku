import { describe, expect, it } from 'vitest';
import { puzzlePath } from './opening';

describe('puzzlePath', () => {
  it('is the share link, or an address in this browser for a puzzle without one', () => {
    expect(puzzlePath({ id: '5', shareCode: '89TU533C' })).toBe('/p/89TU533C');
    expect(puzzlePath({ id: 'my puzzle/1' })).toBe('/local/my%20puzzle%2F1');
  });
});
