import { UserPlus, UserRound, Users } from 'lucide-react';
import { Link } from 'react-router';
import { useLoad } from '../api/useLoad';
import { friendUrl } from '../game/daily';
import { fetchPlayer } from '../player/api';
import { PlayerName } from '../player/PlayerName';
import { SignInCard } from '../player/SignInCard';
import { Card } from '../ui/Card';
import { CopyButton } from '../ui/CopyButton';
import { LoadStatus } from '../ui/LoadStatus';
import { ShareButton } from '../ui/ShareButton';
import { SubPage } from '../ui/SubPage';
import { AddFriendForm } from './AddFriendForm';
import { fetchFriendRequests, fetchFriends, fetchFriendSuggestions, type Friend, type FriendSuggestion } from './api';
import { FriendList } from './FriendList';
import { IncomingRequests, OutgoingRequests } from './FriendRequests';
import { friendsWith, withFriend, withoutRequest, withRequestTo } from './friends';
import { PlayerActions } from './PlayerActions';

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

  // The lists as they are once the server has taken a change, without fetching them again.
  const accepted = (friend: Friend) => update((v) => ({ ...v, ...withFriend(v, friend) }));
  const removed = (playerId: number) => update((v) => ({ ...v, ...withoutRequest(v, playerId) }));

  return (
    <SubPage back={{ to: '/', label: 'Puzzles' }} icon={Users} title="Friends">
      <LoadStatus state={state} onRetry={reload} />
      {loaded && (
        <>
          {!loaded.player.google && <SignInToAddFriends onSignedIn={reload} />}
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
                  else update((v) => ({ ...v, ...withRequestTo(v, sent.friend) }));
                }}
              />
            )}
            <FriendList friends={loaded.friends} onRemoved={(id) => update((v) => ({ ...v, friends: v.friends.filter((f) => f.id !== id) }))} />
            {loaded.requests.outgoing.length > 0 && <OutgoingRequests requests={loaded.requests.outgoing} onCanceled={removed} />}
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

function SignInToAddFriends({ onSignedIn }: { onSignedIn: () => void }) {
  return (
    <SignInCard icon={UserPlus} title="Sign in to add friends" onSignedIn={onSignedIn}>
      Friend requests are for players signed in with Google, so your friends can always find you. Signing in also keeps your streak and times safe on any device.
    </SignInCard>
  );
}

function FriendCode({ code }: { code: string }) {
  const url = friendUrl(code);
  return (
    <div className="grid gap-2">
      <p className="text-sm text-base-content/70">Send friends your link, or have them enter your code on their Friends page. Once you accept their request, you'll see each other's times on the Friends leaderboard.</p>
      <div className="flex flex-wrap items-center gap-2 rounded-box bg-base-200 p-3">
        <span className="font-mono text-2xl font-bold tracking-widest select-all" aria-label={`Your friend code: ${code.split('').join(' ')}`}>
          {code}
        </span>
        <div className="ml-auto flex gap-2">
          <CopyButton text={url} label="Copy link" copiedLabel="Link copied" />
          <ShareButton data={{ title: 'Pidoku', text: 'Add me as a friend on Pidoku and compare times on the daily puzzles:', url }} />
        </div>
      </div>
    </div>
  );
}

function Suggestions({ suggestions }: { suggestions: FriendSuggestion[] }) {
  return (
    <ul className="grid gap-2" aria-label="People you may know">
      {suggestions.map((s) => (
        <li key={s.playerId} className="grid grid-cols-1 gap-1 rounded-field px-2 py-1.5">
          <span className="truncate font-semibold">
            <PlayerName name={s.displayName} />
          </span>
          <span className="text-xs text-base-content/60 wrap-anywhere">{friendsWith(s)}</span>
          <PlayerActions player={{ displayName: s.displayName, profileId: null, playerId: s.playerId, friend: false }} />
        </li>
      ))}
    </ul>
  );
}
