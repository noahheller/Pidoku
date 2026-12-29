import { ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { currentAccount } from '../api/auth';
import { GoogleButton } from '../player/GoogleButton';
import { dismissGooglePrompt, isGooglePromptDismissed } from '../player/storage';

/** A streak this long is worth keeping: past it, players without an account are asked to sign in with Google (and on every ranked solve). */
const STREAK_WORTH_KEEPING = 3;

type GoogleState = { status: 'hidden' } | { status: 'asking' } | { status: 'done'; switched: boolean };

interface GooglePromptProps {
  /** The solve is on a leaderboard, which ranks only players signed in with Google. */
  ranked: boolean;
  /** The player's current streak; 0 until it's known. */
  streak: number;
  onSignedIn: () => void;
}

/**
 * Asks a player without a Google account to sign in. On a puzzle with a leaderboard it asks every
 * time, since only Google accounts are ranked for everyone ("Not now" hides it for this result).
 * Otherwise it asks once their streak is worth keeping, since it lives in this browser's storage
 * only until then; that "Not now" is remembered.
 */
export function GooglePrompt({ ranked, streak, onSignedIn }: GooglePromptProps) {
  const [state, setState] = useState<GoogleState>({ status: 'hidden' });
  const keepStreak = streak >= STREAK_WORTH_KEEPING;
  const wanted = ranked || (keepStreak && !isGooglePromptDismissed());

  useEffect(() => {
    if (!wanted) return;
    let canceled = false;
    void currentAccount().then((account) => {
      if (!canceled && account?.isAnonymous) setState((s) => (s.status === 'hidden' ? { status: 'asking' } : s));
    });
    return () => {
      canceled = true;
    };
  }, [wanted]);

  if (state.status === 'hidden') return null;
  if (state.status === 'done') {
    return (
      <p className="flex items-center gap-1.5 text-sm text-success" role="status">
        <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
        {state.switched
          ? 'Signed in. That Google account already had a player, so this browser uses it now, with your games from here added to it.'
          : ranked
            ? "Signed in. You're on the leaderboard for everyone now."
            : 'Signed in. Your streak is saved to your Google account.'}
      </p>
    );
  }
  const streakLine = keepStreak ? ` It also keeps your ${streak}-day streak safe if this browser's data is cleared.` : '';
  return (
    <div className="grid gap-2 rounded-box bg-base-200 p-3">
      {ranked ? (
        <p className="text-sm">
          <strong>Sign in to show up on the leaderboard.</strong> Only players signed in with Google are ranked for everyone, which keeps cheaters off it. Until then, only you and your friends see your time.
          {streakLine}
        </p>
      ) : (
        <p className="text-sm">
          <strong>Keep your {streak}-day streak.</strong> It's only saved in this browser for now. Sign in with Google so clearing your browser data doesn't lose it, and to play on other devices.
        </p>
      )}
      <div className="flex flex-wrap items-start gap-2">
        <GoogleButton
          className="btn btn-plain btn-sm"
          onDone={(result) => {
            setState({ status: 'done', switched: result === 'switched' });
            onSignedIn();
          }}
        />
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => {
            // Remembered only for the streak reminder: a ranked solve asks again next time.
            if (!ranked) dismissGooglePrompt();
            setState({ status: 'hidden' });
          }}
        >
          Not now
        </button>
      </div>
    </div>
  );
}
