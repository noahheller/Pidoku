import { Check, Clock, DoorOpen, LogOut, Pencil, Play, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useAction } from '../api/useAction';
import { CopyButton } from '../ui/CopyButton';
import { ShareButton } from '../ui/ShareButton';
import { joinParty, startParty, updatePartySettings, type PartyState } from './api';
import { partyUrl, puzzleList } from './party';
import { LobbyMembers } from './PartyMembers';
import { PartySettingsFields, type PartySettings } from './PartySettingsFields';
import type { PartyConnection } from './useParty';

/** Before a party starts: who's in, the link to invite others, and for the host its settings and Start. */
export function Lobby({ party, connection, onLeave }: { party: PartyState; connection: PartyConnection; onLeave: () => void }) {
  const { busy, error: problem, clearError, run } = useAction();
  const [editing, setEditing] = useState<PartySettings | null>(null);
  // Asks for a change to the party, and shows it as the server answers.
  const act = (request: () => Promise<PartyState>, after?: () => void) =>
    run(async () => {
      try {
        connection.apply(await request());
      } catch (e) {
        // Refused, so what's on screen may be out of date.
        connection.refresh();
        throw e;
      }
      after?.();
    });
  const full = party.members.length >= party.maxMembers;
  const enough = party.members.length >= 2;

  useJoinOnArrival(() => {
    if (!party.member && !full) act(() => joinParty(party.code));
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
              ? 'Everyone gets the same puzzles at the same time. The fastest time wins, with penalties added.'
              : 'Everyone fills the same boards together. Correct digits show up for the whole team, and wrong ones add to the team’s time.'}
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
                  clearError();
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
                if (!party.host || confirm('Close this party? Everyone in the lobby will have to leave.')) onLeave();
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

/**
 * Joins right away when the player arrived by typing the code, or by following the host to a rematch:
 * that was the choice to join. Once only (tried on every render until then, as `join` needs the party
 * as it is now), and the history entry forgets it, so coming back after leaving doesn't rejoin.
 */
function useJoinOnArrival(join: () => void): void {
  const location = useLocation();
  const navigate = useNavigate();
  const joinOnArrival = (location.state as { join?: boolean } | null)?.join === true;
  const joined = useRef(false);
  useEffect(() => {
    if (!joinOnArrival || joined.current) return;
    const timer = setTimeout(() => {
      joined.current = true;
      void navigate(location.pathname, { replace: true, state: null });
      join();
    }, 0);
    return () => clearTimeout(timer);
  });
}

function InviteLink({ code }: { code: string }) {
  const url = partyUrl(code);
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
          <CopyButton text={url} label="Copy link" copiedLabel="Link copied" />
          <ShareButton data={{ title: 'Pidoku party', text: 'Join my Pidoku party:', url }} />
        </div>
      </div>
    </div>
  );
}
