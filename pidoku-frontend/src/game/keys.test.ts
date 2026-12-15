import { describe, expect, it } from 'vitest';
import { actionForKey } from './keys';
import { rulesFor } from './rules';

const rules = rulesFor(9);

function key(init: KeyboardEventInit): KeyboardEvent {
  return { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, key: '', code: '', ...init } as KeyboardEvent;
}

describe('actionForKey', () => {
  it('writes a digit on the first press', () => {
    expect(actionForKey(key({ key: '4', code: 'Digit4' }), rules)).toEqual({ type: 'input', digit: 4, asNote: undefined });
  });

  it('ignores a held digit, so it is not toggled in and out (and counted as a mistake again)', () => {
    expect(actionForKey(key({ key: '4', code: 'Digit4', repeat: true }), rules)).toBeNull();
    expect(actionForKey(key({ key: '$', code: 'Digit4', shiftKey: true, repeat: true }), rules)).toBeNull();
  });

  it('ignores held erase and notes-mode keys', () => {
    expect(actionForKey(key({ key: 'Backspace', repeat: true }), rules)).toBeNull();
    expect(actionForKey(key({ key: 'n', repeat: true }), rules)).toBeNull();
  });

  it('keeps repeating arrows and undo/redo', () => {
    expect(actionForKey(key({ key: 'ArrowLeft', repeat: true }), rules)).toEqual({ type: 'move', dRow: 0, dCol: -1 });
    expect(actionForKey(key({ key: 'z', ctrlKey: true, repeat: true }), rules)).toEqual({ type: 'undo' });
    expect(actionForKey(key({ key: 'y', ctrlKey: true, repeat: true }), rules)).toEqual({ type: 'redo' });
  });
});
