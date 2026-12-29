import { useCallback, useState } from 'react';
import type { CelebrationId } from '../game/cosmetics';
import { useCosmetics } from '../player/cosmetics';

interface CelebrationControls {
  /** The one playing, or null. The result waits until it's over. */
  playing: CelebrationId | null;
  /** The player made a move, so a solve from here on is their own. */
  onMove: () => void;
  end: () => void;
}

/**
 * Plays the player's celebration once when they solve the puzzle in this visit by a move of their own (not a
 * board brought in from another device), if they picked one. With reduced motion it wouldn't show, so it's
 * skipped rather than holding the result back behind nothing.
 */
export function useCelebration(completed: boolean): CelebrationControls {
  const { celebration: chosen } = useCosmetics().active;
  const [moved, setMoved] = useState(false);
  const [wasCompleted, setWasCompleted] = useState(completed);
  const [playing, setPlaying] = useState<CelebrationId | null>(null);
  if (completed !== wasCompleted) {
    setWasCompleted(completed);
    if (completed && moved && chosen !== 'none' && !prefersReducedMotion()) setPlaying(chosen);
  }
  const onMove = useCallback(() => setMoved(true), []);
  const end = useCallback(() => setPlaying(null), []);
  return { playing, onMove, end };
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}
