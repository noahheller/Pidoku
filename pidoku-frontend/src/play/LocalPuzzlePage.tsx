import { Navigate, useNavigate, useParams } from 'react-router';
import type { PuzzleDef } from '../game/puzzleFile';
import { Game } from './Game';
import { useOpenedPuzzle } from './useOpenedPuzzle';

/**
 * `/local/{id}`: a puzzle that only exists in this browser (bundled, or loaded from a file).
 *
 * @param puzzles the ones this browser has
 */
export function LocalPuzzlePage({ puzzles }: { puzzles: readonly PuzzleDef[] }) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { puzzle: fromHistory } = useOpenedPuzzle();
  const puzzle = puzzles.find((p) => p.id === id) ?? (fromHistory?.id === id ? fromHistory : null);
  // Only in another browser's storage, or removed since: nothing to show here.
  if (!puzzle) return <Navigate to="/" replace />;
  return <Game key={puzzle.id} puzzle={puzzle} onExit={() => void navigate('/')} />;
}
