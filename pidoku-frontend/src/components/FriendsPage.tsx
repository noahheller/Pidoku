import { Check, ChevronRight, Copy, Flame, Share2, UserPlus, UserRound, Users, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import {
  acceptFriendRequest,
  ApiError,
  errorMessage,
  fetchFriendRequests,
  fetchFriends,
  fetchFriendSuggestions,
  fetchPlayer,
  removeFriend,
  removeFriendRequest,
  sendFriendRequest,
  type Friend,
  type FriendRequest,
  type FriendSuggestion,
  type SentRequest,
} from '../api/client';
import { useLoad } from '../api/useLoad';
import { friendUrl } from '../game/daily';
import { friendsWith } from '../game/friends';
import { clearPlayerCaches } from '../game/storage';
import { reloadCosmetics } from './cosmetics';
import { GoogleButton } from './GoogleButton';
import { PlayerActions } from './PlayerActions';
import { Card, LoadStatus, SubPage } from './SubPage';

/**
 * `/friends`: requests to answer, the player's friend code to send, sending a request by someone's
 * code, the friends they have, and people they may know. Signs the player in (anonymously) when
 * opened, like starting a puzzle does; sending and accepting requests need Google.
 */
export function FriendsPage() {
  const { state, reload, update } = useLoad('friends', async (signal) => {
    const [player, friends, requests, suggestions] = await Promise.all([
      fetchPlayer(signal),
      fetchFriends(signal),
      fetchFriendRequests(signal),
      fetchFriendSuggestions(signal),
    ]);
    return { player, friends, requests, suggestions };
  });
  const loaded = state.status === 'loaded' ? state.value : null;

  const accepted = (friend: Friend) =>
    update((v) => ({
      ...v,
      friends: mergeFriend(v.friends, friend),
      requests: { ...v.requests, incoming: v.requests.incoming.filter((r) => r.playerId !== friend.id) },
    }));
  const removed = (playerId: number) =>
    update((v) => ({
      ...v,
      requests: { incoming: v.requests.incoming.filter((r) => r.playerId !== playerId), outgoing: v.requests.outgoing.filter((r) => r.playerId !== playerId) },
    }));

  return (
    <SubPage back={{ to: '/', label: 'Puzzles' }} icon={Users} title="Friends">
      <LoadStatus state={state} onRetry={reload} />
      {loaded && (
        <>
          {!loaded.player.google && (
            <SignInToAddFriends
              onSignedIn={(result) => {
                if (result === 'switched') {
                  clearPlayerCaches();
                  reloadCosmetics();
                }
                reload();
              }}
            />
          )}
          {loaded.player.displayName === null && (
            <div role="note" className="alert border-base-300 bg-base-100 text-sm">
              <UserRound className="size-5 text-base-content/60" aria-hidden="true" />
              <span>
                Friends see you as Anonymous.{' '}
                <Link to="/me" className="link link-primary">
                  Pick a name
                </Link>
              </span>
            </div>
          )}
          {loaded.requests.incoming.length > 0 && (
            <Card
              title={
                <>
                  Friend requests <span className="badge badge-sm badge-primary tabular-nums">{loaded.requests.incoming.length}</span>
                </>
              }
            >
              <IncomingRequests requests={loaded.requests.incoming} canAccept={loaded.player.google} onAccepted={accepted} onDeclined={removed} />
            </Card>
          )}
          <Card title="Invite friends">
            <FriendCode code={loaded.player.friendCode} />
          </Card>
          <Card
            title={
              <>
                Your friends
                {loaded.friends.length > 0 && <span className="badge badge-sm badge-ghost tabular-nums">{loaded.friends.length}</span>}
              </>
            }
          >
            {loaded.player.google && (
              <AddFriendForm
                onSent={(sent) => {
                  if (sent.status === 'friends') accepted(sent.friend);
                  else update((v) => ({ ...v, requests: { ...v.requests, outgoing: mergeOutgoing(v.requests.outgoing, sent.friend) } }));
                }}
              />
            )}
            <FriendList friends={loaded.friends} onRemoved={(id) => update((v) => ({ ...v, friends: v.friends.filter((f) => f.id !== id) }))} />
            {loaded.requests.outgoing.length > 0 && <OutgoingRequests requests={loaded.requests.outgoing} onCancelled={removed} />}
          </Card>
          {loaded.player.google && loaded.suggestions.length > 0 && (
            <Card title="People you may know">
              <Suggestions suggestions={loaded.suggestions} />
            </Card>
          )}
        </>
      )}
    </SubPage>
  );
}

function SignInToAddFriends({ onSignedIn }: { onSignedIn: (result: 'linked' | 'switched') => void }) {
  return (
    <section className="card border border-base-300 bg-base-100 shadow-sm">
      <div className="card-body items-center gap-3 p-5 text-center">
        <UserPlus className="size-8 text-primary" aria-hidden="true" />
        <h2 className="text-lg font-bold">Sign in to add friends</h2>
        <p className="text-sm text-base-content/70">
          Friend requests are for players signed in with Google, so your friends can always find you. Signing in also keeps your streak and times safe on any device.
        </p>
        <GoogleButton className="btn btn-primary" onDone={onSignedIn} />
      </div>
    </section>
  );
}

function mergeOutgoing(outgoing: FriendRequest[], to: Friend): FriendRequest[] {
  if (outgoing.some((r) => r.playerId === to.id)) return outgoing;
  return [{ playerId: to.id, displayName: to.displayName, mutualFriends: 0, sentAt: new Date().toISOString() }, ...outgoing];
}

/** "2 friends in common", or nothing when there are none. */
function mutualLine(count: number): string | null {
  return count === 0 ? null : `${count} friend${count === 1 ? '' : 's'} in common`;
}

function PlayerName({ name }: { name: string | null }) {
  return name === null ? <span className="text-base-content/60 italic">Anonymous</span> : <>{name}</>;
}

function IncomingRequests({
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
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = (playerId: number, action: () => Promise<void>) => {
    setBusy(playerId);
    setError(null);
    action()
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(null));
  };

  return (
    <div className="grid gap-1">
      <ul className="grid gap-1" aria-label="Friend requests">
        {requests.map((r) => (
          <li key={r.playerId} className="flex items-center gap-2 rounded-field px-2 py-1.5">
            <span className="grid min-w-0 flex-1">
              <span className="truncate font-semibold">
                <PlayerName name={r.displayName} />
              </span>
              {mutualLine(r.mutualFriends) && <span className="text-xs text-base-content/60">{mutualLine(r.mutualFriends)}</span>}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!canAccept || busy === r.playerId}
              title={canAccept ? undefined : 'Sign in with Google to accept'}
              onClick={() => act(r.playerId, () => acceptFriendRequest(r.playerId).then(onAccepted))}
            >
              <Check className="size-4" aria-hidden="true" /> Accept
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy === r.playerId}
              aria-label={`Decline ${r.displayName ?? 'Anonymous'}'s request`}
              onClick={() => act(r.playerId, () => removeFriendRequest(r.playerId).then(() => onDeclined(r.playerId)))}
            >
              Decline
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="text-sm text-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function OutgoingRequests({ requests, onCancelled }: { requests: FriendRequest[]; onCancelled: (playerId: number) => void }) {
  return (
    <div className="grid gap-1 border-t border-base-300 pt-3">
      <h3 className="text-sm font-semibold text-base-content/70">Waiting for them to accept</h3>
      <ul className="grid gap-1" aria-label="Requests you sent">
        {requests.map((r) => (
          <li key={r.playerId} className="flex items-center gap-2 rounded-field px-2 py-1">
            <span className="min-w-0 flex-1 truncate text-sm">
              <PlayerName name={r.displayName} />
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              aria-label={`Cancel your request to ${r.displayName ?? 'Anonymous'}`}
              onClick={() => {
                removeFriendRequest(r.playerId)
                  .then(() => onCancelled(r.playerId))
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

function Suggestions({ suggestions }: { suggestions: FriendSuggestion[] }) {
  return (
    <ul className="grid gap-2" aria-label="People you may know">
      {suggestions.map((s) => (
        <li key={s.playerId} className="grid gap-1 rounded-field px-2 py-1.5">
          <span className="font-semibold">
            <PlayerName name={s.displayName} />
          </span>
          <span className="text-xs text-base-content/60">{friendsWith(s)}</span>
          <PlayerActions player={{ displayName: s.displayName, profileId: null, playerId: s.playerId, friend: false }} />
        </li>
      ))}
    </ul>
  );
}

function mergeFriend(friends: Friend[], friend: Friend): Friend[] {
  return friends.some((f) => f.id === friend.id) ? friends : [...friends, friend];
}

function FriendCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const url = friendUrl(code);
  const canShare = typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // No clipboard access: the code is on screen to copy by hand.
    }
  };
  const share = () => {
    navigator.share({ title: 'Pidoku', text: 'Add me as a friend on Pidoku and compare times on the daily puzzles:', url }).catch(() => {
      // Cancelled, or not allowed: nothing to do.
    });
  };

  return (
    <div className="grid gap-2">
      <p className="text-sm text-base-content/70">Send friends your link, or have them enter your code on their Friends page. Once you accept their request, you'll see each other's times on the Friends leaderboard.</p>
      <div className="flex flex-wrap items-center gap-2 rounded-box bg-base-200 p-3">
        <span className="font-mono text-2xl font-bold tracking-widest select-all" aria-label={`Your friend code: ${code.split('').join(' ')}`}>
          {code}
        </span>
        <div className="ml-auto flex gap-2">
          <button type="button" className="btn btn-plain btn-sm" onClick={copy}>
            {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
            {copied ? 'Link copied' : 'Copy link'}
          </button>
          {canShare && (
            <button type="button" className="btn btn-sm btn-primary" onClick={share}>
              <Share2 className="size-4" aria-hidden="true" /> Share
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function AddFriendForm({ onSent }: { onSent: (sent: SentRequest) => void }) {
  const [code, setCode] = useState('');
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const add = (e: FormEvent) => {
    e.preventDefault();
    setAdding(true);
    setMessage(null);
    sendFriendRequest({ friendCode: code })
      .then((sent) => {
        onSent(sent);
        setCode('');
        const name = sent.friend.displayName ?? 'Anonymous';
        setMessage({ ok: true, text: sent.status === 'friends' ? `${name} is now your friend.` : `Request sent. You'll be friends once ${name} accepts.` });
      })
      .catch((err: unknown) => setMessage({ ok: false, text: errorMessage(err) }))
      .finally(() => setAdding(false));
  };

  return (
    <form className="grid gap-2" onSubmit={add}>
      <label htmlFor="friend-code" className="text-sm font-semibold">
        Add a friend by code
      </label>
      <div className="flex gap-2">
        {/* text-base (16px) so iOS doesn't zoom in when the field is focused. */}
        <input
          id="friend-code"
          className="input min-w-0 flex-1 font-mono text-base uppercase placeholder:font-sans placeholder:normal-case"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={12}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="e.g. 7KQ4M2XD"
        />
        <button type="submit" className="btn btn-plain" disabled={adding || !code.trim()}>
          {adding ? <span className="loading loading-spinner loading-xs" aria-hidden="true" /> : <UserPlus className="size-4" aria-hidden="true" />} Send request
        </button>
      </div>
      {message && (
        <p className={`text-sm ${message.ok ? 'text-success' : 'text-error'}`} role={message.ok ? 'status' : 'alert'}>
          {message.text}
        </p>
      )}
    </form>
  );
}

function FriendList({ friends, onRemoved }: { friends: Friend[]; onRemoved: (id: number) => void }) {
  const [error, setError] = useState<string | null>(null);
  if (friends.length === 0) return <p className="text-sm text-base-content/60">No friends yet. Send them your link above, or find people on a leaderboard, and their times will show on the Friends leaderboard.</p>;

  const remove = (friend: Friend) => {
    if (!confirm(`Remove ${friend.displayName ?? 'this friend'}? You'll each drop off the other's Friends leaderboard.`)) return;
    setError(null);
    removeFriend(friend.id)
      .then(() => onRemoved(friend.id))
      .catch((err: unknown) => setError(errorMessage(err)));
  };

  return (
    <div className="grid gap-1">
      <ul className="grid gap-1 border-t border-base-300 pt-3" aria-label="Your friends">
        {friends.map((friend) => (
          <li key={friend.id} className="flex items-center gap-2 rounded-field px-2 py-1.5 hover:bg-base-200">
            <Link to={`/players/${friend.id}`} className="flex min-w-0 flex-1 items-center gap-2 rounded-field py-0.5 focus-visible:outline-2 focus-visible:outline-primary">
              <span className="min-w-0 flex-1 truncate">{friend.displayName ?? <span className="text-base-content/60 italic">Anonymous</span>}</span>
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
      {error && (
        <p className="text-sm text-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

type Adding =
  | { status: 'ready' }
  | { status: 'adding' }
  | { status: 'done'; sent: SentRequest }
  | { status: 'signIn' }
  | { status: 'failed'; message: string };

/** `/f/{code}`: a friend's invite link. Sending the request signs the player in, like starting a puzzle; it needs Google. */
export function AddFriendPage() {
  const { code = '' } = useParams();
  const [state, setState] = useState<Adding>({ status: 'ready' });
  const shown = code.toUpperCase();

  const add = () => {
    setState({ status: 'adding' });
    sendFriendRequest({ friendCode: code })
      .then((sent) => setState({ status: 'done', sent }))
      .catch((e: unknown) => setState(e instanceof ApiError && e.status === 403 ? { status: 'signIn' } : { status: 'failed', message: errorMessage(e) }));
  };

  const name = state.status === 'done' ? (state.sent.friend.displayName ?? 'your friend') : '';
  return (
    <main className="mx-auto grid max-w-md gap-4 px-4 pt-12">
      <section className="card border border-base-300 bg-base-100 shadow-sm">
        <div className="card-body items-center gap-4 p-6 text-center sm:p-8">
          <UserPlus className="size-10 text-primary" aria-hidden="true" />
          {state.status === 'done' && state.sent.status === 'friends' ? (
            <>
              <h1 className="text-2xl font-bold">You're friends!</h1>
              <p className="text-base-content/80">You and {name} can now see each other's times on the Friends leaderboard.</p>
              <Link to="/" className="btn btn-primary w-full">
                Play today's puzzles
              </Link>
            </>
          ) : state.status === 'done' ? (
            <>
              <h1 className="text-2xl font-bold">Request sent</h1>
              <p className="text-base-content/80">You'll be friends once {name} accepts, and then you'll see each other's times on the Friends leaderboard.</p>
              <Link to="/" className="btn btn-primary w-full">
                Play today's puzzles
              </Link>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold">Add a friend</h1>
              <p className="text-base-content/80">
                Someone sent you their Pidoku friend code <span className="font-mono font-bold tracking-wider">{shown}</span>. Send them a friend request to compare times on the daily puzzles.
              </p>
              {state.status === 'signIn' ? (
                <>
                  <p className="text-sm text-base-content/70">Friend requests are for players signed in with Google.</p>
                  <GoogleButton className="btn btn-primary btn-lg w-full" onDone={add} />
                </>
              ) : (
                <button type="button" className="btn btn-primary btn-lg w-full" onClick={add} disabled={state.status === 'adding'}>
                  {state.status === 'adding' ? <span className="loading loading-spinner loading-sm" aria-hidden="true" /> : <UserPlus className="size-5" aria-hidden="true" />} Send friend
                  request
                </button>
              )}
              {state.status === 'failed' && (
                <p className="text-sm text-error" role="alert">
                  {state.message}
                </p>
              )}
            </>
          )}
        </div>
      </section>
      <Link to="/friends" className="link link-primary text-center">
        Your friends
      </Link>
    </main>
  );
}
