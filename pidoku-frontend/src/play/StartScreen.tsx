import { CalendarDays, Play, Swords } from 'lucide-react';
import { dailyNumber } from '../game/daily';
import { countClues, formatDate, formatPenalty, formatTime } from '../game/format';
import type { PuzzleDef } from '../game/puzzleFile';
import type { TimeToBeat } from '../leaderboard/leaderboardStats';

/**
 * A daily, or a challenge, before it starts: what it is, and a Start button. The board stays
 * hidden, so the clock can't be beaten by studying it first.
 */
export function StartScreen({ puzzle, timeToBeat, onStart }: { puzzle: PuzzleDef; timeToBeat: TimeToBeat | null; onStart: () => void }) {
  const date = puzzle.dailyDate;
  return (
    <section className="card mx-auto w-full max-w-md border border-base-300 bg-base-100 shadow-sm" aria-labelledby="start-title">
      <div className="card-body items-center gap-4 p-6 text-center sm:p-8">
        {date ? (
          <p className="flex items-center gap-1.5 text-sm text-base-content/60">
            <CalendarDays className="size-4" aria-hidden="true" /> Pidoku #{dailyNumber(date)} · {formatDate(date)}
          </p>
        ) : (
          <p className="flex items-center gap-1.5 text-sm text-base-content/60">
            <Swords className="size-4" aria-hidden="true" /> Challenge · {puzzle.shareCode}
          </p>
        )}
        <h2 id="start-title" className="text-3xl font-bold">
          {puzzle.difficulty}
        </h2>
        <p className="text-sm text-base-content/60">{countClues(puzzle.givens)} clues</p>
        {timeToBeat && (
          <p className="rounded-box bg-primary/10 px-4 py-2 text-lg wrap-anywhere">
            <span className="font-semibold">{timeToBeat.name ?? (timeToBeat.friend ? 'A friend' : 'Someone')}</span> solved this in{' '}
            <span className="font-semibold tabular-nums">{formatTime(timeToBeat.elapsedMs)}</span>
            {timeToBeat.penaltyMs > 0 && <span className="text-sm text-warning tabular-nums"> {formatPenalty(timeToBeat.penaltyMs)}</span>}. Can you beat it?
          </p>
        )}
        <p className="text-base-content/80">
          The clock starts when you press Start. It runs while the puzzle is on screen and pauses when you go back to
          Puzzles or switch to another tab. The clock resumes when you return to the puzzle.
        </p>
        <button type="button" className="btn btn-primary btn-lg w-full" onClick={onStart} autoFocus>
          <Play className="size-5" aria-hidden="true" /> Start
        </button>
      </div>
    </section>
  );
}
