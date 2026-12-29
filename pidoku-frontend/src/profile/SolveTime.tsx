import { CloudOff } from 'lucide-react';
import { formatPenalty, formatTime } from '../game/format';
import type { HistorySolve } from './api';

/** How a solve went, for a row of a list: its time, with what was added for mistakes and hints, and the mistakes. */
export function SolveTime({ solve }: { solve: Pick<HistorySolve, 'elapsedMs' | 'penaltyMs' | 'mistakes' | 'late'> }) {
  return (
    <>
      <span className="font-semibold tabular-nums">
        {formatTime(solve.elapsedMs)}
        {solve.penaltyMs > 0 && <span className="ml-1 text-xs font-normal text-warning">{formatPenalty(solve.penaltyMs)}</span>}
      </span>{' '}
      <span className={solve.mistakes === 0 ? 'text-success' : 'text-base-content/60'}>{solve.mistakes === 0 ? '✓' : `${solve.mistakes}✗`}</span>
      {solve.late && <CloudOff className="size-3.5 text-base-content/50" aria-label="Sent late" />}
    </>
  );
}
