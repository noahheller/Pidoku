import { PartyPopper, WifiOff } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, errorMessage } from '../api/http';
import { BackLink } from '../ui/BackLink';
import { Failed, Loading } from '../ui/LoadStatus';
import { leaveParty, type PartyState } from './api';
import { CoopGame } from './CoopGame';
import { Lobby } from './Lobby';
import { puzzleList, secondsUntil } from './party';
import { PartyProgress, PartyResults } from './PartyMembers';
import { RaceGame } from './RaceGame';
import { useNow } from './useNow';
import { useParty, type PartyConnection } from './useParty';

/**
 * `/r/:code`: a party, from its lobby through the countdown and the game to the results. Signs the
 * player in (anonymously) when opened, like starting a puzzle does: anyone with the link may join.
 * Opened with `{ join: true }` in the history state (a code typed in, or following the host to a
 * rematch), it joins the lobby right away.
 */
export function PartyPage() {
  const { code = '' } = useParams();
  // A party of its own for each code, so moving on to a rematch starts from nothing.
  return <PartyScreen key={code.toUpperCase()} code={code.toUpperCase()} />;
}

function PartyScreen({ code }: { code: string }) {
  const connection = useParty(code);
  const { party, error, reconnecting } = connection;
  const navigate = useNavigate();

  const leave = () => {
    if (!party) return;
    leaveParty(party.code)
      .then(() => (party.status === 'lobby' ? navigate('/') : connection.refresh()))
      .catch(() => connection.refresh());
  };

  const wide = party?.status === 'running' && party.member;
  return (
    <main className={`mx-auto grid gap-4 px-2 pt-2 pb-16 sm:px-4 sm:pt-4 ${wide ? 'max-w-[1040px]' : 'max-w-xl'}`}>
      <header className="flex flex-wrap items-center gap-3">
        <BackLink to="/" label="Puzzles" />
        <h1 className="flex flex-1 items-center gap-2 text-2xl font-bold">
          <PartyPopper className="size-6 text-primary" aria-hidden="true" /> {party ? (party.mode === 'race' ? 'Party race' : 'Co-op party') : 'Party'}
        </h1>
      </header>
      {reconnecting && party && (
        <div role="status" className="alert alert-soft alert-warning">
          <WifiOff className="size-5" aria-hidden="true" /> Reconnecting…
        </div>
      )}
      {!party && error !== null && (
        <Failed message={error instanceof ApiError && error.status === 404 ? 'There’s no party with this code. Check the link, or ask for a new one.' : errorMessage(error)} onRetry={connection.refresh} />
      )}
      {!party && error === null && <Loading />}
      {party && <PartyView party={party} connection={connection} onLeave={leave} />}
    </main>
  );
}

function PartyView({ party, connection, onLeave }: { party: PartyState; connection: PartyConnection; onLeave: () => void }) {
  const counting = party.status === 'running' && party.startsAt !== null;
  const now = useNow(250, counting);
  switch (party.status) {
    case 'cancelled':
      return (
        <section className="card border border-base-300 bg-base-100 shadow-sm">
          <div className="card-body items-start gap-3 p-5">
            <p>This party closed before it started.</p>
            <Link to="/party" className="btn btn-primary">
              <PartyPopper className="size-4" aria-hidden="true" /> Host a party
            </Link>
          </div>
        </section>
      );
    case 'finished':
      return <PartyResults party={party} />;
    case 'lobby':
      return <Lobby party={party} connection={connection} onLeave={onLeave} />;
    case 'running': {
      if (!party.member) {
        return (
          <>
            <p className="text-base-content/70">This party started without you. Here's how it's going.</p>
            <PartyProgress party={party} />
          </>
        );
      }
      const left = party.startsAt ? secondsUntil(party.startsAt, now, connection.offsetMs) : 0;
      if (left > 0) return <Countdown seconds={left} party={party} />;
      return party.mode === 'race' ? <RaceGame party={party} connection={connection} onLeave={onLeave} /> : <CoopGame party={party} connection={connection} onLeave={onLeave} />;
    }
  }
}

function Countdown({ seconds, party }: { seconds: number; party: PartyState }) {
  return (
    <section className="card border border-base-300 bg-base-100 shadow-sm" aria-labelledby="countdown">
      <div className="card-body items-center gap-2 p-8 text-center">
        <p className="text-base-content/70">{party.mode === 'race' ? 'The race starts in' : 'The first board shows in'}</p>
        <p id="countdown" className="text-7xl font-bold tabular-nums" role="timer" aria-live="assertive">
          {seconds}
        </p>
        <p className="text-sm text-base-content/60">{puzzleList(party)}</p>
      </div>
    </section>
  );
}
