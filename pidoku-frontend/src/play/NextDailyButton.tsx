import { ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router';
import { fetchDailyOn } from '../api/puzzles';
import { useLoad } from '../api/useLoad';
import { nextUnsolved } from '../game/daily';
import type { PuzzleDef } from '../game/puzzleFile';
import { loadProgress } from '../storage/progress';
import { Spinner } from '../ui/Spinner';
import { puzzlePath, type OpenedPuzzle } from './opening';

/**
 * Straight on to the next of the date's dailies not yet solved here ("Next: Daily Medium"), so one
 * solve leads to the next. "More puzzles" once they're all solved, or when they can't be fetched
 * (an old daily from a share link: the API only serves dates that are today somewhere).
 */
export function NextDailyButton({ puzzle, onExit }: { puzzle: PuzzleDef; onExit: () => void }) {
  const navigate = useNavigate();
  const { state: next } = useLoad(puzzle.id, async (signal) => {
    const { puzzles } = await fetchDailyOn(puzzle.dailyDate!, signal);
    return nextUnsolved(puzzles, puzzle.id, (id) => loadProgress(id)?.completed === true);
  });

  if (next.status === 'loading') {
    return (
      <button type="button" className="btn btn-sm btn-primary" disabled>
        <Spinner /> Next daily
      </button>
    );
  }
  // Failed: there's no next one to offer.
  const following = next.status === 'loaded' ? next.value : null;
  if (!following?.shareCode) {
    return (
      <button type="button" className="btn btn-sm btn-primary" onClick={onExit}>
        More puzzles
      </button>
    );
  }
  return (
    <button
      type="button"
      className="btn btn-sm btn-primary"
      // The puzzle rides along in the history entry, as when it's opened from the home screen.
      onClick={() => void navigate(puzzlePath(following), { state: { puzzle: following } satisfies OpenedPuzzle })}
    >
      Next: {following.name} <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
    </button>
  );
}
