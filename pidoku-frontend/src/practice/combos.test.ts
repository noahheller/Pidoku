import { describe, expect, it } from 'vitest';
import type { ApiComboLesson } from '../api/client';
import { strategyName } from '../game/strategies';
import { comboLesson, gradeStage } from './combos';
import { comboText, comboTitle } from './lessonText';
// The API serves this file to supporters as is; the engine writes it (LessonExport.COMBOS).
import combosSource from '../../../pidoku-api/src/main/resources/practice/combos.json?raw';

const file = JSON.parse(combosSource) as { size: number; combos: Omit<ApiComboLesson, 'size'>[] };
const lessons = file.combos.map((c) => comboLesson({ ...c, size: file.size }));

describe('combo lessons', () => {
  it('reads every combo the engine wrote: an example and three boards, each the technique then a single', () => {
    expect(lessons.map((l) => l.strategy)).toEqual(['NAKED_PAIR', 'INTERSECTION_REMOVAL', 'HIDDEN_PAIR', 'NAKED_TRIPLE', 'HIDDEN_TRIPLE', 'X_WING', 'W_WING']);
    for (const lesson of lessons) {
      expect(lesson.practice).toHaveLength(3);
      for (const board of [lesson.example, ...lesson.practice]) {
        expect(board.first.strategy).toBe(lesson.strategy);
        expect(board.then.board).toEqual(board.first.board);
        expect(['HIDDEN_SINGLE_BOX', 'HIDDEN_SINGLE_LINE', 'NAKED_SINGLE']).toContain(board.then.strategy);
        expect(board.then.explained.every((e) => e !== null)).toBe(true);
      }
    }
  });

  it('accepts the technique, then any single it left, with that single explained', async () => {
    const board = lessons.find((l) => l.strategy === 'X_WING')!.example;
    const first = board.first.moves[0];
    expect((await gradeStage(board.first)({ kind: 'remove', eliminations: first.eliminations! })).verdict).toBe('CORRECT');

    for (const [i, single] of board.then.moves.entries()) {
      if (single.cell === undefined) throw new Error('A single places a digit');
      const result = await gradeStage(board.then)({ kind: 'place', cell: single.cell, digit: single.digit });
      expect(result.verdict).toBe('CORRECT');
      expect(result.move).toBe(board.then.explained[i]);
    }
    // The technique's candidates aren't gone until the first stage: a single on the old notes isn't one.
    const empty = board.then.board.findIndex((d, cell) => d === 0 && !board.then.moves.some((m) => m.cell === cell));
    expect((await gradeStage(board.then)({ kind: 'place', cell: empty, digit: board.then.solution[empty] })).verdict).toBe('NOT_THIS_TECHNIQUE');
  });

  it('names each combo and keeps its wording short', () => {
    for (const { strategy } of lessons) {
      const name = strategyName(strategy)!;
      const text = comboText(strategy, name);
      expect(text.summary.split('. ')).toHaveLength(1);
      for (const section of text.sections) for (const point of section.points) expect((typeof point === 'string' ? point : point.text).split(' ').length).toBeLessThanOrEqual(35);
    }
    expect(comboTitle('X-Wing')).toBe('X-Wing → single');
    expect(comboText('X_WING', 'X-Wing').summary).toBe('Find the X-Wing, then the single it leaves.');
    expect(comboText('INTERSECTION_REMOVAL', 'Pointing and claiming').summary).toBe('Find the pointing or claiming move, then the single it leaves.');
    expect(comboText('NAKED_PAIR', 'Naked pair').idea).toMatch(/^The naked pair doesn’t/);
  });
});
