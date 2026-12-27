import { DoorOpen, PartyPopper } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, createParty, fetchPartyAllowance } from '../../api/client';
import { useAction } from '../../api/useAction';
import { useLoad } from '../../api/useLoad';
import { normalizePartyCode, partiesLeftText } from '../../game/party';
import { SignInCard } from '../../player/SignInCard';
import { Card } from '../../ui/Card';
import { ErrorText } from '../../ui/ErrorText';
import { LoadStatus } from '../../ui/LoadStatus';
import { SubPage } from '../../ui/SubPage';
import { PartySettingsFields, type PartySettings } from './PartySettingsFields';

/**
 * `/party`: joining a party by its code, and hosting one. The host picks race or co-op and one to
 * three puzzles' difficulties, then gets a lobby with a link and code to send. Hosting needs
 * Google; joining doesn't.
 */
export function NewPartyPage() {
  const { state, reload } = useLoad('party-allowance', (signal) => fetchPartyAllowance(signal));
  const allowance = state.status === 'loaded' ? state.value : null;
  const [settings, setSettings] = useState<PartySettings>({ mode: 'race', difficulties: ['easy'], sharedNotes: false });
  const { busy, error: problem, run } = useAction();
  const navigate = useNavigate();

  const open = async () => {
    try {
      const party = await createParty(settings.mode, settings.difficulties, settings.sharedNotes);
      await navigate(`/r/${party.code}`);
    } catch (e) {
      // None left after all: show how many there really are.
      if (e instanceof ApiError && e.status === 429) reload();
      throw e;
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    run(open);
  };

  const left = allowance ? partiesLeftText(allowance) : null;
  const none = allowance?.partiesLeft === 0;

  return (
    <SubPage back={{ to: '/', label: 'Puzzles' }} icon={PartyPopper} title="Host a party">
      <JoinByCode />
      <LoadStatus state={state} onRetry={reload} />
      {allowance && !allowance.google && (
        <SignInCard icon={PartyPopper} title="Sign in to host a party" onSignedIn={reload}>
          Hosting needs a Google sign-in. Anyone you send the link to can join without one.
        </SignInCard>
      )}
      {allowance?.google && (
        <form onSubmit={submit} className="grid gap-5">
          <PartySettingsFields value={settings} onChange={setSettings} />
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

/** Joining a party by the code someone read out or sent, instead of its link. */
function JoinByCode() {
  const [input, setInput] = useState('');
  const [invalid, setInvalid] = useState(false);
  const navigate = useNavigate();
  const join = (event: FormEvent) => {
    event.preventDefault();
    const code = normalizePartyCode(input);
    setInvalid(code === null);
    // Typing the code is the decision to join: the lobby joins them as it opens.
    if (code) void navigate(`/r/${code}`, { state: { join: true } });
  };
  return (
    <Card title="Join a party">
      <form className="grid gap-2" onSubmit={join}>
        <label htmlFor="party-code" className="text-sm text-base-content/70">
          Got a code from the host? Type it here, or paste their link.
        </label>
        <div className="flex gap-2">
          {/* text-base (16px) so iOS doesn't zoom in when the field is focused. */}
          <input
            id="party-code"
            className="input min-w-0 flex-1 font-mono text-base uppercase placeholder:font-sans placeholder:normal-case"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setInvalid(false);
            }}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="e.g. 7KQ4M2XD"
            aria-invalid={invalid}
            aria-describedby={invalid ? 'party-code-error' : undefined}
          />
          <button type="submit" className="btn btn-plain" disabled={!input.trim()}>
            <DoorOpen className="size-4" aria-hidden="true" /> Join
          </button>
        </div>
        {invalid && <ErrorText id="party-code-error">That isn’t a party code: they’re 8 letters and digits, like 7KQ4M2XD.</ErrorText>}
      </form>
    </Card>
  );
}
