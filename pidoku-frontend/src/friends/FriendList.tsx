import { ChevronRight, Flame, X } from 'lucide-react';
import { Link } from 'react-router';
import { useAction } from '../api/useAction';
import { PlayerName } from '../player/PlayerName';
import { ErrorText } from '../ui/ErrorText';
import { removeFriend, type Friend } from './api';

/** The friends the player has, each with a way to their profile, and to remove them. */
export function FriendList({ friends, onRemoved }: { friends: Friend[]; onRemoved: (id: number) => void }) {
  const { error, run } = useAction();
  if (friends.length === 0) return <p className="text-sm text-base-content/60">No friends yet. Send them your link above, or find people on a leaderboard, and their times will show on the Friends leaderboard.</p>;

  const remove = (friend: Friend) => {
    if (!confirm(`Remove ${friend.displayName ?? 'this friend'}? You'll each drop off the other's Friends leaderboard.`)) return;
    run(() => removeFriend(friend.id).then(() => onRemoved(friend.id)));
  };

  return (
    <div className="grid gap-1">
      <ul className="grid grid-cols-1 gap-1 border-t border-base-300 pt-3" aria-label="Your friends">
        {friends.map((friend) => (
          <li key={friend.id} className="flex items-center gap-2 rounded-field px-2 py-1.5 hover:bg-base-200">
            <Link to={`/players/${friend.id}`} className="flex min-w-0 flex-1 items-center gap-2 rounded-field py-0.5 focus-visible:outline-2 focus-visible:outline-primary">
              <span className="min-w-0 flex-1 truncate">
                <PlayerName name={friend.displayName} />
              </span>
              {friend.currentStreak !== null && friend.currentStreak > 0 && (
                <span className="flex items-center gap-0.5 text-sm font-semibold text-warning tabular-nums" title={`${friend.currentStreak}-day streak`}>
                  <Flame className="size-4" aria-hidden="true" /> {friend.currentStreak}
                  <span className="sr-only">-day streak</span>
                </span>
              )}
              <ChevronRight className="size-4 shrink-0 text-base-content/40" aria-hidden="true" />
            </Link>
            <button
              type="button"
              className="btn btn-circle btn-ghost btn-xs text-base-content/60 hover:bg-error/10 hover:text-error"
              aria-label={`Remove ${friend.displayName ?? 'friend'}`}
              onClick={() => remove(friend)}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
