import { Flame } from 'lucide-react';
import { Link } from 'react-router';
import { strategyName } from '../game/strategies';
import { hasLesson } from '../practice/practice';
import type { PuzzleBreakdown } from './api';
import { summaryLine } from './steps';
import { techniqueLabel } from './wording';

/**
 * What a puzzle needed, for anyone who solved it: the techniques with how often each came up (the
 * hardest marked, each with a lesson linked to it), and a line on what made it hard. Technique names
 * only, nothing about where they came up.
 */
export function BreakdownSummary({ breakdown }: { breakdown: PuzzleBreakdown }) {
  return (
    <div className="grid gap-2">
      <ul className="flex flex-wrap gap-1.5" aria-label="Techniques it needed">
        {breakdown.techniques.map((t) => {
          const hardest = t.strategy === breakdown.hardestStrategy;
          const label = techniqueLabel(t.strategy, t.count);
          const className = `badge ${hardest ? 'badge-primary' : 'badge-outline'} gap-1`;
          const content = (
            <>
              {hardest && <Flame className="size-3.5" aria-hidden="true" />}
              {label}
              {hardest && <span className="sr-only"> (the hardest)</span>}
            </>
          );
          return (
            <li key={t.strategy}>
              {hasLesson(t.strategy) ? (
                <Link to={`/practice/${t.strategy}`} className={`${className} hover:underline`} title={`The ${strategyName(t.strategy)} lesson`}>
                  {content}
                </Link>
              ) : (
                <span className={className}>{content}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-base-content/70">
        {summaryLine(breakdown)} {breakdown.stepCount} steps in all.
      </p>
    </div>
  );
}
