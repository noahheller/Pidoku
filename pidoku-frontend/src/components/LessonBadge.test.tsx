import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LESSON_TECHNIQUES } from '../game/practice';
import { LessonBadge } from './LessonBadge';

describe('LessonBadge', () => {
  it.each(LESSON_TECHNIQUES.map((t) => [t.strategy, t.tier]))('has a drawing for the %s lesson', (strategy, tier) => {
    const svg = renderToStaticMarkup(<LessonBadge strategy={strategy} tier={tier} earned />);
    expect(svg).toContain(`data-badge="${strategy}"`);
  });

  it("draws an empty hexagon for a technique it doesn't know", () => {
    expect(renderToStaticMarkup(<LessonBadge strategy="NAKED_QUAD" tier="HARD" earned={false} />)).toContain('data-badge="none"');
  });
});
