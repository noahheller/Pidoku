import { Link, useNavigate, useParams } from 'react-router';
import { fetchByShareCode } from '../api/puzzles';
import { useLoad } from '../api/useLoad';
import { Failed, Loading } from '../ui/LoadStatus';
import { challengeFor } from './challenge';
import { Game } from './Game';
import { useOpenedOnce, useOpenedPuzzle } from './useOpenedPuzzle';

/** `/p/{shareCode}`: a puzzle from the API. This is the share link, so it works opened cold. */
export function SharedPuzzlePage() {
  const { shareCode = '' } = useParams();
  const navigate = useNavigate();
  const { puzzle: fromHistory, timeToBeat: historyChallenge = null } = useOpenedPuzzle();
  const { replay, notice } = useOpenedOnce();
  const known = fromHistory?.shareCode?.toUpperCase() === shareCode.toUpperCase() ? fromHistory : null;
  // A puzzle that came with the link needs no fetching.
  const { state: fetched, reload } = useLoad(known ? null : shareCode, async (signal) => {
    const puzzle = await fetchByShareCode(shareCode, signal);
    return { puzzle, timeToBeat: await challengeFor(puzzle, signal) };
  });
  // Opened from someone's puzzle history: their time, rather than the leaderboard's. Once Start is
  // pressed the saved progress takes over, so it no longer shows.
  const opened = known ? { puzzle: known, timeToBeat: historyChallenge } : fetched.status === 'loaded' ? fetched.value : null;

  if (opened) {
    // key resets all game state when switching puzzles.
    return <Game key={opened.puzzle.id} puzzle={opened.puzzle} timeToBeat={opened.timeToBeat} replay={replay} notice={notice} onExit={() => void navigate('/')} />;
  }
  return (
    <main className="mx-auto grid max-w-xl gap-4 px-4 pt-12">
      {fetched.status === 'failed' ? (
        <Failed message={fetched.message} onRetry={reload} />
      ) : (
        <Loading>Loading puzzle {shareCode.toUpperCase()}…</Loading>
      )}
      <Link to="/" className="link link-primary">
        Go to today's puzzles
      </Link>
    </main>
  );
}
