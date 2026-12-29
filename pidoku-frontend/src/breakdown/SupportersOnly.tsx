import { Lock } from 'lucide-react';
import { Link } from 'react-router';
import { KOFI_URL } from '../player/support';
import { SupporterCard } from '../player/SupporterCard';

/** For a player without a supporter badge: what the walkthrough is, and where to get it. */
export function SupportersOnly({ compact = false }: { compact?: boolean }) {
  const text = 'Supporters can set their own solve against the solver\'s (where their time went, their longest time spent thinking, a replay) and step through the whole solve, move by move.';
  if (compact) {
    return (
      <p className="flex items-start gap-1.5 text-sm">
        <Lock className="mt-0.5 size-4 shrink-0 text-secondary" aria-hidden="true" />
        <span>
          {text}{' '}
          {KOFI_URL !== null && (
            <Link to="/me/support" className="link link-primary">
              Support Pidoku
            </Link>
          )}
        </span>
      </p>
    );
  }
  return (
    <SupporterCard title="Your solve and the solver's, for supporters">
      {text} It's a thank-you for supporting Pidoku on Ko-fi, and it's only for puzzles you've already solved.
    </SupporterCard>
  );
}
