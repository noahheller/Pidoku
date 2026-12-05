import { describe, expect, it } from 'vitest';
import { comboText, lessonText, WORDED_LESSONS, type LessonText } from './lessonText';
import { LESSONS } from './lessons';

describe('lesson wording', () => {
  it('covers exactly the techniques with a lesson', () => {
    expect([...WORDED_LESSONS].sort()).toEqual(LESSONS.map((l) => l.strategy).sort());
  });

  it('keeps the card summary to one sentence and every bullet short', () => {
    for (const { strategy } of LESSONS) {
      const text = lessonText(strategy)!;
      expect(text.summary.match(/\. |\.$/g), strategy).toHaveLength(1);
      expect(text.sections.length, strategy).toBeGreaterThan(0);
      for (const point of text.sections.flatMap((s) => s.points)) {
        const words = (typeof point === 'string' ? point : point.text).split(' ').length;
        expect(words, `${strategy}: ${JSON.stringify(point)}`).toBeLessThanOrEqual(25);
      }
    }
  });

  it('says it in plain words, without solver jargon', () => {
    const all: [string, LessonText][] = [...LESSONS.map((l): [string, LessonText] => [l.strategy, lessonText(l.strategy)!]), ['combo', comboText('X-Wing')]];
    for (const [strategy, text] of all) {
      const words = [text.summary, text.idea, text.pi ?? '', ...text.sections.flatMap((s) => s.points.map((p) => (typeof p === 'string' ? p : p.text)))].join(' ');
      expect(words, strategy).not.toMatch(/\b(units?|candidates?|copies)\b/i);
    }
  });

  it('numbers the steps to spot each technique', () => {
    for (const { strategy } of LESSONS) {
      const spot = lessonText(strategy)!.sections.filter((s) => s.title === 'How to spot it');
      for (const section of spot) expect(section.steps, strategy).toBe(true);
    }
  });
});
