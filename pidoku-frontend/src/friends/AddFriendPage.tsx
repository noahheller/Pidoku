import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError, errorMessage } from '../api/http';
import { GoogleButton } from '../player/GoogleButton';
import { ErrorText } from '../ui/ErrorText';
import { Spinner } from '../ui/Spinner';
import { sendFriendRequest, type SentRequest } from './api';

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
              <p className="text-base-content/80 wrap-anywhere">You and {name} can now see each other's times on the Friends leaderboard.</p>
              <Link to="/" className="btn btn-primary w-full">
                Play today's puzzles
              </Link>
            </>
          ) : state.status === 'done' ? (
            <>
              <h1 className="text-2xl font-bold">Request sent</h1>
              <p className="text-base-content/80 wrap-anywhere">You'll be friends once {name} accepts, and then you'll see each other's times on the Friends leaderboard.</p>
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
                  {state.status === 'adding' ? <Spinner size="sm" /> : <UserPlus className="size-5" aria-hidden="true" />} Send friend
                  request
                </button>
              )}
              {state.status === 'failed' && <ErrorText>{state.message}</ErrorText>}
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
