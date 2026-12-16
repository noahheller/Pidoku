import { Check, Clock, Copy, DoorOpen, LogOut, PartyPopper, Pencil, Play, Share2, Users, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ApiError, errorMessage, joinParty, leaveParty, startParty, updatePartySettings, type PartyState } from '../../api/client';
import { useParty, type PartyConnection } from '../../api/useParty';
import { partyUrl, puzzleList, secondsUntil } from '../../game/party';
import { BackLink, Failed, Loading } from '../SubPage';
import { CoopGame } from './CoopGame';
import { LobbyMembers, PartyProgress, PartyResults } from './PartyMembers';
import { PartySettingsFields, type PartySettings } from './PartySettingsFields';
import { useNow } from './useNow';
import { RaceGame } from './RaceGame';

/**
 * `/r/:code`: a party, from its lobby through the countdown and the game to the results. Signs the
 * player in (anonymously) when opened, like starting a puzzle does: anyone with the link may join.
 * Opened with `{ join: true }` in the history state (a code typed in, or following the host to a
 * rematch), it joins the lobby straight away.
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

function Lobby({ party, connection, onLeave }: { party: PartyState; connection: PartyConnection; onLeave: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState<PartySettings | null>(null);
  const act = (request: () => Promise<PartyState>, after?: () => void) => {
    setBusy(true);
    setProblem(null);
    request()
      .then((state) => {
        connection.apply(state);
        after?.();
      })
      .catch((e: unknown) => {
        setProblem(errorMessage(e));
        connection.refresh();
      })
      .finally(() => setBusy(false));
  };
  const full = party.members.length >= party.maxMembers;
  const enough = party.members.length >= 2;

  // Arrived by typing the code, or following the host to a rematch: that was the choice to join.
  // Once only (on every render until then, as it needs the party), and the history entry forgets
  // it, so coming back after leaving doesn't rejoin.
  const location = useLocation();
  const navigate = useNavigate();
  const joinOnArrival = (location.state as { join?: boolean } | null)?.join === true;
  const joined = useRef(false);
  useEffect(() => {
    if (!joinOnArrival || joined.current) return;
    const timer = setTimeout(() => {
      joined.current = true;
      void navigate(location.pathname, { replace: true, state: null });
      if (!party.member && !full) act(() => joinParty(party.code));
    }, 0);
    return () => clearTimeout(timer);
  });

  if (editing) {
    return (
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          act(() => updatePartySettings(party.code, editing.mode, editing.difficulties, editing.sharedNotes), () => setEditing(null));
        }}
      >
        <PartySettingsFields value={editing} onChange={setEditing} />
        {problem && (
          <div role="alert" className="alert alert-soft alert-warning">
            {problem}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Check className="size-4" aria-hidden="true" /> Save
          </button>
          <button type="button" className="btn btn-plain" disabled={busy} onClick={() => setEditing(null)}>
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <>
      <section className="card border border-base-300 bg-base-100 shadow-sm">
        <div className="card-body gap-4 p-4 sm:p-5">
          <p>
            {party.mode === 'race'
              ? 'Everyone gets the same puzzles at the same time. Solve the puzzles the fasted (with penalties) to win.'
              : 'Everyone fills the same boards together. Right digits show up for the whole team; wrong ones add to the team’s time.'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1 text-sm text-base-content/70">
              {party.difficulties.length === 1 ? 'One puzzle' : `${party.difficulties.length} puzzles`}: {puzzleList(party)}
              {party.mode === 'coop' && (party.sharedNotes ? ' · Notes shared' : ' · Notes your own')}
            </p>
            {party.host && (
              <button
                type="button"
                className="btn btn-plain btn-sm"
                disabled={busy}
                onClick={() => {
                  setProblem(null);
                  setEditing({ mode: party.mode, difficulties: party.difficulties, sharedNotes: party.sharedNotes ?? false });
                }}
              >
                <Pencil className="size-4" aria-hidden="true" /> Change
              </button>
            )}
          </div>
          {party.member && <InviteLink code={party.code} />}
          {!party.member &&
            (full ? (
              <p className="text-base-content/70">This party is full.</p>
            ) : (
              <button type="button" className="btn btn-primary w-fit" disabled={busy} onClick={() => act(() => joinParty(party.code))}>
                <DoorOpen className="size-4" aria-hidden="true" /> Join the party
              </button>
            ))}
          {problem && (
            <div role="alert" className="alert alert-soft alert-warning">
              {problem}
            </div>
          )}
        </div>
      </section>

      <section className="card border border-base-300 bg-base-100 shadow-sm" aria-labelledby="players-title">
        <div className="card-body gap-3 p-4 sm:p-5">
          <h2 id="players-title" className="flex items-center gap-2 text-lg font-semibold">
            <Users className="size-5 text-primary" aria-hidden="true" /> Players ({party.members.length} of {party.maxMembers})
          </h2>
          <LobbyMembers party={party} />
          {party.host ? (
            <>
              <button type="button" className="btn btn-primary" disabled={busy || !enough} onClick={() => act(() => startParty(party.code))}>
                <Play className="size-4" aria-hidden="true" /> Start
              </button>
              {!enough && <p className="text-sm text-base-content/60">Send the link to at least one more player to start.</p>}
            </>
          ) : (
            party.member && (
              <p className="flex items-center gap-1.5 text-sm text-base-content/70">
                <span className="loading loading-dots loading-xs" aria-hidden="true" /> Waiting for the host to start…
              </p>
            )
          )}
          {party.lobbyExpiresAt && (
            <p className="flex items-center gap-1.5 text-xs text-base-content/60">
              <Clock className="size-3.5" aria-hidden="true" /> The lobby closes at{' '}
              {new Date(party.lobbyExpiresAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} if it hasn't started.
            </p>
          )}
          {party.member && (
            <button
              type="button"
              className="btn btn-ghost btn-sm w-fit text-base-content/70"
              onClick={() => {
                if (!party.host || confirm('Close this party? Everyone in the lobby is sent home.')) onLeave();
              }}
            >
              <LogOut className="size-4" aria-hidden="true" /> {party.host ? 'Close the party' : 'Leave'}
            </button>
          )}
        </div>
      </section>
    </>
  );
}

function InviteLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const url = partyUrl(code);
  const canShare = typeof navigator.share === 'function';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // No clipboard access: the link is on screen to copy by hand.
    }
  };
  const share = () => {
    navigator.share({ title: 'Pidoku party', text: 'Join my Pidoku party:', url }).catch(() => {
      // Cancelled, or not allowed: nothing to do.
    });
  };
  return (
    <div className="grid gap-2">
      <p className="text-sm text-base-content/70">
        Send this link to the people you want to play with, or have them type the code{' '}
        <span className="font-mono font-semibold tracking-wider text-base-content" aria-label="Party code">
          {code}
        </span>{' '}
        under Party.
      </p>
      <div className="flex flex-wrap items-center gap-2 rounded-box bg-base-200 p-3">
        <span className="font-mono text-sm break-all select-all" aria-label="Party link">
          {url}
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
