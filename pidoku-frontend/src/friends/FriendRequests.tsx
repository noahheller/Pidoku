import { Check } from 'lucide-react';
import { useAction } from '../api/useAction';
import { nameOrAnonymous } from '../game/format';
import { PlayerName } from '../player/PlayerName';
import { ErrorText } from '../ui/ErrorText';
import { acceptFriendRequest, removeFriendRequest, type Friend, type FriendRequest } from './api';
import { mutualLine } from './friends';

/** The requests to answer. Accepting one needs a Google account. */
export function IncomingRequests({
  requests,
  canAccept,
  onAccepted,
  onDeclined,
}: {
  requests: FriendRequest[];
  canAccept: boolean;
  onAccepted: (friend: Friend) => void;
  onDeclined: (playerId: number) => void;
}) {
  const { busyWith, error, run } = useAction<number>();

  return (
    <div className="grid gap-1">
      <ul className="grid grid-cols-1 gap-1" aria-label="Friend requests">
        {requests.map((r) => (
          <li key={r.playerId} className="flex items-center gap-2 rounded-field px-2 py-1.5">
            <span className="grid min-w-0 flex-1 grid-cols-1">
              <span className="truncate font-semibold">
                <PlayerName name={r.displayName} />
              </span>
              {mutualLine(r.mutualFriends) && <span className="text-xs text-base-content/60">{mutualLine(r.mutualFriends)}</span>}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!canAccept || busyWith === r.playerId}
              title={canAccept ? undefined : 'Sign in with Google to accept'}
              onClick={() => run(() => acceptFriendRequest(r.playerId).then(onAccepted), r.playerId)}
            >
              <Check className="size-4" aria-hidden="true" /> Accept
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busyWith === r.playerId}
              aria-label={`Decline ${nameOrAnonymous(r.displayName)}'s request`}
              onClick={() => run(() => removeFriendRequest(r.playerId).then(() => onDeclined(r.playerId)), r.playerId)}
            >
              Decline
            </button>
          </li>
        ))}
      </ul>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** The requests nobody has answered yet, to take back. */
export function OutgoingRequests({ requests, onCanceled }: { requests: FriendRequest[]; onCanceled: (playerId: number) => void }) {
  return (
    <div className="grid gap-1 border-t border-base-300 pt-3">
      <h3 className="text-sm font-semibold text-base-content/70">Waiting for them to accept</h3>
      <ul className="grid grid-cols-1 gap-1" aria-label="Requests you sent">
        {requests.map((r) => (
          <li key={r.playerId} className="flex items-center gap-2 rounded-field px-2 py-1">
            <span className="min-w-0 flex-1 truncate text-sm">
              <PlayerName name={r.displayName} />
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              aria-label={`Cancel your request to ${nameOrAnonymous(r.displayName)}`}
              onClick={() => {
                removeFriendRequest(r.playerId)
                  .then(() => onCanceled(r.playerId))
                  .catch(() => {
                    // Still listed: they can try again.
                  });
              }}
            >
              Cancel
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
