import { Handshake, PartyPopper, Plus, Swords, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, createParty, DIFFICULTIES, errorMessage, fetchPartyAllowance, type Difficulty, type PartyMode } from '../../api/client';
import { useLoad } from '../../api/useLoad';
import { MAX_PARTY_PUZZLES, partiesLeftText } from '../../game/party';
import { clearPlayerCaches } from '../../game/storage';
import { reloadCosmetics } from '../cosmetics';
import { GoogleButton } from '../GoogleButton';
import { Card, LoadStatus, SubPage } from '../SubPage';

const MODES: { mode: PartyMode; icon: typeof Swords; title: string; text: string }[] = [
  { mode: 'race', icon: Swords, title: 'Race', text: 'Everyone gets the same puzzles at the same moment. Fastest to finish wins.' },
  { mode: 'coop', icon: Handshake, title: 'Co-op', text: 'Everyone fills the same boards together, as a team.' },
];

/**
 * `/party`: hosting a party. The host picks race or co-op and one to three puzzles' difficulties,
 * then gets a lobby with a link to send. Hosting needs Google; joining doesn't.
 */
export function NewPartyPage() {
  const { state, reload } = useLoad('party-allowance', (signal) => fetchPartyAllowance(signal));
  const allowance = state.status === 'loaded' ? state.value : null;
  const [mode, setMode] = useState<PartyMode>('race');
  const [difficulties, setDifficulties] = useState<Difficulty[]>(['easy']);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const navigate = useNavigate();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    createParty(mode, difficulties)
      .then((party) => navigate(`/r/${party.code}`))
      .catch((e: unknown) => {
        setProblem(errorMessage(e));
        if (e instanceof ApiError && e.status === 429) reload();
        setBusy(false);
      });
  };
  const setAt = (i: number, d: Difficulty) => setDifficulties((ds) => ds.map((x, j) => (j === i ? d : x)));

  const left = allowance ? partiesLeftText(allowance) : null;
  const none = allowance?.partiesLeft === 0;

  return (
    <SubPage back={{ to: '/', label: 'Puzzles' }} icon={PartyPopper} title="Host a party">
      <LoadStatus state={state} onRetry={reload} />
      {allowance && !allowance.google && (
        <section className="card border border-base-300 bg-base-100 shadow-sm">
          <div className="card-body items-center gap-3 p-5 text-center">
            <PartyPopper className="size-8 text-primary" aria-hidden="true" />
            <h2 className="text-lg font-bold">Sign in to host a party</h2>
            <p className="text-sm text-base-content/70">
              Hosting needs a Google sign-in. Anyone you send the link to can join without one.
            </p>
            <GoogleButton
              className="btn btn-primary"
              onDone={(result) => {
                if (result === 'switched') {
                  clearPlayerCaches();
                  reloadCosmetics();
                }
                reload();
              }}
            />
          </div>
        </section>
      )}
      {allowance?.google && (
        <form onSubmit={submit} className="grid gap-5">
          <Card title="How you'll play">
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Mode">
              {MODES.map(({ mode: m, icon: Icon, title, text }) => (
                <label key={m} className={`flex cursor-pointer gap-3 rounded-box border p-3 ${mode === m ? 'border-primary bg-primary/10' : 'border-base-300'}`}>
                  <input type="radio" name="mode" className="radio radio-primary radio-sm mt-0.5" checked={mode === m} onChange={() => setMode(m)} />
                  <span className="grid gap-1">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <Icon className="size-4" aria-hidden="true" /> {title}
                    </span>
                    <span className="text-sm text-base-content/70">{text}</span>
                  </span>
                </label>
              ))}
            </div>
          </Card>
          <Card title="Puzzles">
            <ol className="grid gap-2">
              {difficulties.map((d, i) => (
                <li key={i} className="flex items-center gap-2">
                  <label className="flex flex-1 items-center gap-3">
                    <span className="w-20 text-sm text-base-content/70">Puzzle {i + 1}</span>
                    <select className="select select-sm flex-1" aria-label={`Puzzle ${i + 1} difficulty`} value={d} onChange={(e) => setAt(i, e.target.value as Difficulty)}>
                      {DIFFICULTIES.map((x) => (
                        <option key={x} value={x}>
                          {x[0].toUpperCase() + x.slice(1)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {difficulties.length > 1 && (
                    <button type="button" className="btn btn-ghost btn-sm btn-square" aria-label={`Remove puzzle ${i + 1}`} onClick={() => setDifficulties((ds) => ds.filter((_, j) => j !== i))}>
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ol>
            {difficulties.length < MAX_PARTY_PUZZLES && (
              <button type="button" className="btn btn-plain btn-sm w-fit" onClick={() => setDifficulties((ds) => [...ds, ds.at(-1)!])}>
                <Plus className="size-4" aria-hidden="true" /> Add a puzzle
              </button>
            )}
          </Card>
          {problem && (
            <div role="alert" className="alert alert-soft alert-warning">
              {problem}
            </div>
          )}
          <div className="grid gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy || none}>
              <PartyPopper className="size-4" aria-hidden="true" /> Open the lobby
            </button>
            {left && (
              <p className="text-sm text-base-content/60">
                {left}. A party counts once it starts.{' '}
                {none && (
                  <Link to="/me/support" className="link link-primary">
                    Supporters host as many as they like.
                  </Link>
                )}
              </p>
            )}
          </div>
        </form>
      )}
    </SubPage>
  );
}
