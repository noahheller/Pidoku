import type { ReactNode } from 'react';

/**
 * What went wrong with something the player did (see `useAction`), read out by screen readers as it
 * appears. Nothing while there's nothing wrong.
 *
 * @param id for the field it's about to point at (`aria-describedby`)
 */
export function ErrorText({ id, small = false, children }: { id?: string; small?: boolean; children: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} className={`${small ? 'text-xs' : 'text-sm'} text-error`} role="alert">
      {children}
    </p>
  );
}
