import { describe, expect, it } from 'vitest';
import { lessonText, WORDED_LESSONS } from './lessonText';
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
        expect(words, `${strategy}: ${JSON.stringify(point)}`).toBeLessThanOrEqual(35);
      }
    }
  });
});
