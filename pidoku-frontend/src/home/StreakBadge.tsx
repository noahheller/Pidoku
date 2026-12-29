import { Flame } from 'lucide-react';
import { useState } from 'react';
import { localDate } from '../game/daily';
import { loadStreak } from '../player/storage';
import { useStreak } from '../player/useStreak';
import { hasAccount } from '../storage/account';

/**
 * The player's streak, once they have one. The cached one shows at once (if it's from today) while a
 * fresh one is fetched. A first-time visitor isn't signed in just to find they have none, but anyone with
 * an account is asked about: signing in to another player's clears the cached one (see forgetPlayer).
 */
export function StreakBadge() {
  const [cached] = useState(loadStreak);
  const [signedInBefore] = useState(hasAccount);
  const [today] = useState(() => localDate(new Date()));
  const streak = useStreak(signedInBefore) ?? (cached?.asOf === today ? cached : null);
  if (!streak || streak.current === 0) return null;
  return (
    <span className="flex w-full items-center gap-1 text-sm font-semibold text-warning sm:ml-auto sm:w-auto">
      <Flame className="size-4" aria-hidden="true" />
      {streak.current}-day streak
      {!streak.solvedToday && <span className="font-normal text-base-content/60">· solve one today to keep it</span>}
    </span>
  );
}
