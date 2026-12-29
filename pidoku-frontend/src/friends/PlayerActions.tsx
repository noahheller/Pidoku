import { Check, ChevronRight, LogIn, UserCheck, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useAction } from '../api/useAction';
import { nameOrAnonymous } from '../game/format';
import { ErrorText } from '../ui/ErrorText';
import { Spinner } from '../ui/Spinner';
import { sendFriendRequest, type SentRequest } from './api';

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

/**
 * What the viewer can do about another player: open their profile, and ask them to be friends.
 * Viewers who can't send requests (not signed in with Google) are told how to.
 */
export function PlayerActions({ player }: { player: OtherPlayer }) {
  /** Where the two stand: friends, waiting for the other to accept, or neither. */
  const [standing, setStanding] = useState<SentRequest['status'] | null>(player.friend ? 'friends' : null);
  const { busy, error, run } = useAction();

  const add = (playerId: number) => run(() => sendFriendRequest({ playerId }).then((sent) => setStanding(sent.status)));

  return (
    <div className="grid grid-cols-1 gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {player.profileId !== null && (
          <Link to={`/players/${player.profileId}`} className="btn btn-plain btn-xs">
            Profile <ChevronRight className="size-3.5" aria-hidden="true" />
          </Link>
        )}
        {standing === 'friends' ? (
          <span className="flex items-center gap-1 text-xs font-semibold text-success">
            <UserCheck className="size-3.5" aria-hidden="true" /> Friends
          </span>
        ) : standing === 'sent' ? (
          <span className="flex items-center gap-1 text-xs font-semibold text-base-content/70" role="status">
            <Check className="size-3.5" aria-hidden="true" /> Request sent
          </span>
        ) : player.playerId !== null ? (
          <button type="button" className="btn btn-primary btn-xs max-w-full" onClick={() => add(player.playerId!)} disabled={busy}>
            {busy ? <Spinner /> : <UserPlus className="size-3.5" aria-hidden="true" />}
            {/* A long name is shortened, the words around it aren't. */}
            <span className="flex min-w-0 whitespace-pre">
              <span>Add </span>
              <span className="truncate">{nameOrAnonymous(player.displayName)}</span>
              <span> as a friend</span>
            </span>
          </button>
        ) : (
          <Link to="/me/account" className="link link-primary flex items-center gap-1 text-xs">
            <LogIn className="size-3.5" aria-hidden="true" /> Sign in with Google to add friends
          </Link>
        )}
      </div>
      <ErrorText small>{error}</ErrorText>
    </div>
  );
}
