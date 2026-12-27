import type { ReactNode } from 'react';

/** Above a party's board: which of its puzzles this is, and how it's going (GameStats). */
export function PartyPuzzleHeader({ position, count, difficulty, children }: { position: number; count: number; difficulty: string | null; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <h2 className="flex-1 text-lg font-bold">
        Puzzle {position} of {count}
        <span className="ml-2 badge badge-outline badge-sm font-semibold text-base-content/70">{difficulty}</span>
      </h2>
      {children}
    </div>
  );
}
