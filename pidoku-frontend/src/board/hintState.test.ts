import { describe, expect, it } from 'vitest';
import { gameReducer, newGame, type GameState } from '../game/game';
import { hasMistake, isActedOn, visibleHint, visibleNotice } from './hintState';
import { almostSolved, FIRST, givens, LAST, topRowHint } from './testBoard';

const start = newGame(almostSolved());
const write = (state: GameState, cell: number, digit: number) => gameReducer({ ...state, selected: cell }, { type: 'input', digit });

/** A hint about the top row, asked for on the board as it starts. */
const given = { values: [...givens], hint: topRowHint() };

describe('a hint', () => {
  it('is acted on by a right digit where it points, not by any other', () => {
    expect(isActedOn(given, start)).toBe(false);
    expect(isActedOn(given, write(start, LAST, 4))).toBe(false);
    expect(isActedOn(given, write(start, FIRST, 2))).toBe(false);
    expect(isActedOn(given, write(start, FIRST, 6))).toBe(true);
  });

  it("can't be told to be acted on without a solution to check with", () => {
    const unsolved = newGame(almostSolved({ solution: null }));
    expect(isActedOn(given, write(unsolved, FIRST, 6))).toBe(false);
  });

  it('is hidden while there is a wrong digit anywhere, and once the puzzle is solved', () => {
    const wrong = write(start, LAST, 2);
    expect(hasMistake(wrong)).toBe(true);
    expect(visibleHint(given, start)).toBe(given.hint);
    expect(visibleHint(given, wrong)).toBeNull();
    expect(visibleHint(given, { ...start, completed: true })).toBeNull();
    expect(visibleHint(null, start)).toBeNull();
  });
});

describe('a notice', () => {
  const notice = { values: start.values, message: 'Nothing to hint at.' };

  it('stays while only notes or the clock change, and goes with the next digit', () => {
    expect(visibleNotice(notice, gameReducer(start, { type: 'tick', ms: 1_000 }))).toBe('Nothing to hint at.');
    expect(visibleNotice(notice, gameReducer({ ...start, selected: FIRST }, { type: 'input', digit: 6, asNote: true }))).toBe('Nothing to hint at.');
    expect(visibleNotice(notice, write(start, LAST, 4))).toBeNull();
    expect(visibleNotice(notice, { ...start, completed: true })).toBeNull();
  });
});
