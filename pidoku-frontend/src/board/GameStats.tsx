import { CircleX, Timer } from 'lucide-react';
import { formatPenalty, formatTime } from '../game/format';

interface GameStatsProps {
  elapsedMs: number;
  /** What the time is of, as its tooltip. */
  timeTitle?: string;
  /** What mistakes and hints add to it; not shown while it's 0. */
  penaltyMs: number;
  /** For screen readers, after the penalty: "added for ...". */
  penaltyNote: string;
  /** Null for a puzzle that can't tell (it came without its solution). */
  mistakes: number | null;
  mistakesTitle?: string;
  className: string;
}

/** How a game is going, above its board: the time, what's added to it, and the mistakes. */
export function GameStats({ elapsedMs, timeTitle = 'Time', penaltyMs, penaltyNote, mistakes, mistakesTitle = 'Mistakes', className }: GameStatsProps) {
  return (
    <div className={`flex gap-4 tabular-nums ${className}`} aria-live="off">
      <span className="flex items-center gap-1" title={timeTitle}>
        <Timer className="size-4 shrink-0" aria-hidden="true" /> {formatTime(elapsedMs)}
      </span>
      {penaltyMs > 0 && (
        <span className="-ml-3 text-warning" title="Penalty">
          {formatPenalty(penaltyMs)}
          <span className="sr-only"> {penaltyNote}</span>
        </span>
      )}
      {mistakes !== null && (
        <span className="flex items-center gap-1" title={mistakesTitle}>
          <CircleX className="size-4 shrink-0" aria-hidden="true" /> {mistakes}
        </span>
      )}
    </div>
  );
}
