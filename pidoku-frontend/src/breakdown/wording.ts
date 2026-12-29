import { strategyName } from '../game/strategies';
import { placesDigits, withArticle } from '../practice/practice';

/** Phrases the breakdown's sentences are made of. */

/** A technique and how often it came up: "X-Wing ×2", or just "X-Wing" once. */
export function techniqueLabel(strategy: string, count: number): string {
  const name = strategyName(strategy) ?? strategy;
  return count > 1 ? `${name} ×${count}` : name;
}

/** "a naked pair", "an X-Wing", "an intersection removal". */
export function aTechnique(strategy: string): string {
  return withArticle(strategyName(strategy) ?? strategy);
}

/** What a digit needed, as the end of a sentence: "a hidden single", "a naked pair first", "a few singles ahead". */
export function neededPhrase(strategy: string | null, direct: boolean): string | null {
  if (!strategy) return null;
  if (direct) return aTechnique(strategy);
  return placesDigits(strategy) ? 'a few singles ahead' : `${aTechnique(strategy)} first`;
}

/** "row 4, column 7" for a cell index. */
export function cellName(size: number, cell: number): string {
  return `row ${Math.floor(cell / size) + 1}, column ${(cell % size) + 1}`;
}

/** What a wrong digit the board allowed was: all we can see of it. */
export const NOT_ITS_DIGIT = 'not its digit, though the board still allowed it (a guess, or a misread)';

/** "a", "a and b", "a, b and c". */
export function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
