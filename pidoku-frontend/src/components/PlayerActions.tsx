import { Check, ChevronRight, LogIn, UserCheck, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { errorMessage, sendFriendRequest } from '../api/client';

/** Another player, as a leaderboard or a party shows them. */
export interface OtherPlayer {
  displayName: string | null;
  /** For their profile, if the viewer may open it. */
  profileId: number | null;
  /** For a friend request, if the viewer may send one (signed in with Google). */
  playerId: number | null;
  /** Already the viewer's friend. */
  friend: boolean;
}

type Sending = { status: 'idle' } | { status: 'sending' } | { status: 'sent' } | { status: 'friends' } | { status: 'failed'; message: string };

/**
 * What the viewer can do about another player: open their profile, and ask them to be friends.
 * Viewers who can't send requests (not signed in with Google) are told how to.
 */
export function PlayerActions({ player }: { player: OtherPlayer }) {
  const [sending, setSending] = useState<Sending>(player.friend ? { status: 'friends' } : { status: 'idle' });
  const name = player.displayName ?? 'Anonymous';

  const add = (playerId: number) => {
    setSending({ status: 'sending' });
    sendFriendRequest({ playerId })
      .then((sent) => setSending({ status: sent.status === 'friends' ? 'friends' : 'sent' }))
      .catch((e: unknown) => setSending({ status: 'failed', message: errorMessage(e) }));
  };

  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {player.profileId !== null && (
          <Link to={`/players/${player.profileId}`} className="btn btn-plain btn-xs">
            Profile <ChevronRight className="size-3.5" aria-hidden="true" />
          </Link>
        )}
        {sending.status === 'friends' ? (
          <span className="flex items-center gap-1 text-xs font-semibold text-success">
            <UserCheck className="size-3.5" aria-hidden="true" /> Friends
          </span>
        ) : sending.status === 'sent' ? (
          <span className="flex items-center gap-1 text-xs font-semibold text-base-content/70" role="status">
            <Check className="size-3.5" aria-hidden="true" /> Request sent
          </span>
        ) : player.playerId !== null ? (
          <button type="button" className="btn btn-primary btn-xs" onClick={() => add(player.playerId!)} disabled={sending.status === 'sending'}>
            {sending.status === 'sending' ? <span className="loading loading-spinner loading-xs" aria-hidden="true" /> : <UserPlus className="size-3.5" aria-hidden="true" />}
            Add {name} as a friend
          </button>
        ) : (
          <Link to="/me/account" className="link link-primary flex items-center gap-1 text-xs">
            <LogIn className="size-3.5" aria-hidden="true" /> Sign in with Google to add friends
          </Link>
        )}
      </div>
      {sending.status === 'failed' && (
        <p className="text-xs text-error" role="alert">
          {sending.message}
        </p>
      )}
    </div>
  );
}
