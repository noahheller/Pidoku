import { removeAll } from './local';
import { clearSolves } from './solveHistory';

/** Forgets everything Pidoku keeps in this browser: progress, results, puzzles, settings. */
export function clearAllLocalData(): void {
  removeAll('pidoku:');
  void clearSolves();
}
