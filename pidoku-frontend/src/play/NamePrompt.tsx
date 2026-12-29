import { Check } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAction } from '../api/useAction';
import { useLoad } from '../api/useLoad';
import { fetchPlayer, updateDisplayName } from '../player/api';
import { dismissNamePrompt, isNamePromptDismissed } from '../player/storage';
import { ErrorText } from '../ui/ErrorText';
import { Spinner } from '../ui/Spinner';

/**
 * Asks for a display name, for friends and leaderboards, if the player has none and hasn't said
 * no before. Shown with the first recorded result.
 */
export function NamePrompt() {
  const [dismissed, setDismissed] = useState(isNamePromptDismissed);
  const { state } = useLoad(dismissed ? null : 'name-prompt', fetchPlayer);
  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  // If it can't be fetched, ask another time.
  if (dismissed || state.status !== 'loaded' || state.value.displayName !== null) return null;
  if (savedName !== null) {
    return (
      <p className="flex items-center gap-1.5 text-sm text-success" role="status">
        <Check className="size-4 shrink-0" aria-hidden="true" />
        <span className="wrap-anywhere">
          Friends will see you as {savedName}. Change it any time on the{' '}
          <Link to="/me" className="link">
            You
          </Link>{' '}
          page.
        </span>
      </p>
    );
  }

  const save = (e: FormEvent) => {
    e.preventDefault();
    run(() => updateDisplayName(name).then((player) => setSavedName(player.displayName ?? name.trim())));
  };

  return (
    <form className="grid gap-2 rounded-box bg-base-200 p-3" onSubmit={save}>
      <label htmlFor="display-name" className="text-sm font-semibold">
        What should friends see you as?
      </label>
      <div className="flex flex-wrap gap-2">
        {/* text-base (16px) so iOS doesn't zoom in when the field is focused. */}
        <input
          id="display-name"
          className="input input-sm min-w-0 flex-1 text-base"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          autoComplete="nickname"
          placeholder="Your name"
          aria-describedby={error ? 'display-name-error' : undefined}
        />
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !name.trim()}>
          {busy && <Spinner />} Save
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => {
            dismissNamePrompt();
            setDismissed(true);
          }}
        >
          Not now
        </button>
      </div>
      <ErrorText id="display-name-error">{error}</ErrorText>
    </form>
  );
}
