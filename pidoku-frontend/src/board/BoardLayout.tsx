import type { ReactNode } from 'react';

/** A board with what goes beside it (digits, buttons, hints), or below it on a phone. */
export function BoardLayout({ board, children }: { board: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-center gap-6">
      {board}
      <div className="grid w-full gap-4 sm:w-[min(100%,360px)]">{children}</div>
    </div>
  );
}
