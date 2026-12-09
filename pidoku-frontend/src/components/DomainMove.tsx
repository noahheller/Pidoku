import { ArrowRight, ShieldCheck, TriangleAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { existingAccount } from '../api/auth';
import { fetchStreak } from '../api/client';
import { isSkipConfirmed, OLD_ORIGIN, SKIP_PHRASE } from '../game/domainMove';
import { clearPlayerCaches, loadStreak, movedWithoutGoogle, setMovedWithoutGoogle } from '../game/storage';
import { reloadCosmetics } from './cosmetics';
import { GoogleButton } from './GoogleButton';
import { arrivedFrom, flushThenLeave, forgetArrival, leave } from './useDomainMove';

/**
 * The move from pidoku.web.app to pidoku.com (see game/domainMove.ts).
 *
 * On the old address an anonymous player is held on a full-page screen (`MoveScreen`) until they
 * sign in with Google, or type out that they're giving their progress up. Nothing records that
 * choice there, so their anonymous account stays in that browser and going back shows the screen
 * again: on pidoku.com, `MovedBanner` keeps offering that way back until they sign in.
 */

/** The old address's hold on an anonymous player: sign in with Google, or deliberately start over. */
export function MoveScreen() {
  const [step, setStep] = useState<'ask' | 'confirm-skip'>('ask');
  const [leaving, setLeaving] = useState(false);

  const signedIn = () => {
    setLeaving(true);
    void flushThenLeave('moved');
  };

  return (
    <main className="mx-auto grid max-w-md gap-6 px-4 pt-12 pb-16" aria-labelledby="move-title">
      <div className="grid gap-2 text-center">
        <p className="text-5xl font-semibold text-primary" aria-hidden="true">
          π
        </p>
        <h1 id="move-title" className="text-2xl font-semibold">
          Pidoku is moving to pidoku.com
        </h1>
      </div>

      {leaving ? (
        <p className="flex items-center justify-center gap-2 text-success" role="status">
          <ShieldCheck className="size-5" aria-hidden="true" /> Saved to your Google account. Taking you to pidoku.com…
        </p>
      ) : step === 'ask' ? (
        <>
          <p className="text-center">
            Your streak, stats, friends and name are only saved in this browser, on this address. <strong>Sign in with Google</strong> to bring them with you, then sign in with the
            same Google account on pidoku.com.
          </p>
          <GoogleButton className="btn btn-primary btn-lg w-full" onDone={signedIn} />
          <button type="button" className="mt-6 justify-self-center text-xs text-base-content/50 underline underline-offset-2" onClick={() => setStep('confirm-skip')}>
            I don't want to keep my progress
          </button>
        </>
      ) : (
        <ConfirmSkip onBack={() => setStep('ask')} onSignedIn={signedIn} />
      )}
    </main>
  );
}

/** Giving up progress: says what goes, and only happens with `SKIP_PHRASE` typed out. */
function ConfirmSkip({ onBack, onSignedIn }: { onBack: () => void; onSignedIn: () => void }) {
  const [typed, setTyped] = useState('');
  const [streak, setStreak] = useState(() => loadStreak());

  useEffect(() => {
    const controller = new AbortController();
    fetchStreak(controller.signal)
      .then((s) => setStreak({ ...s, asOf: '' }))
      .catch(() => {
        // Offline: the cached one will do.
      });
    return () => controller.abort();
  }, []);

  const confirmed = isSkipConfirmed(typed);

  return (
    <div className="grid gap-4">
      <div role="alert" className="alert alert-warning alert-soft items-start">
        <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
        <div className="grid gap-1 text-sm">
          <p className="font-semibold">You'll start from nothing on pidoku.com.</p>
          <ul className="list-disc pl-4">
            {streak && streak.current > 0 && <li>Your {streak.current}-day streak</li>}
            {streak && streak.best > 0 && <li>Your best streak of {streak.best} days</li>}
            <li>Your solves, times and stats</li>
            <li>Your friends and your name</li>
          </ul>
        </div>
      </div>

      <GoogleButton className="btn btn-primary w-full" onDone={onSignedIn} />

      <div className="grid gap-2 rounded-box border border-base-300 p-3">
        <label className="grid gap-1 text-sm">
          <span>
            To start over without them, type <strong>{SKIP_PHRASE}</strong>:
          </span>
          <input type="text" className="input w-full" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </label>
        <button type="button" className="btn btn-sm btn-outline btn-error" disabled={!confirmed} onClick={() => leave('skip')}>
          Start over on pidoku.com
        </button>
      </div>

      <button type="button" className="btn btn-ghost btn-sm justify-self-center" onClick={onBack}>
        Go back
      </button>
    </div>
  );
}

/** Pages the banner may show on: not over a board, where it would push the game down. */
function bannerPage(pathname: string): boolean {
  return pathname === '/' || pathname === '/me' || pathname.startsWith('/me/');
}

/**
 * On pidoku.com, for a player who came from the old address and hasn't signed in with Google here:
 * a nudge to sign in and pick up where they left off, or, if they gave their progress up there, the
 * way back to it (their anonymous account is still in this browser at the old address).
 */
export function MovedBanner() {
  const { pathname } = useLocation();
  const [kind, setKind] = useState<'none' | 'welcome' | 'skipped'>('none');

  useEffect(() => {
    const skipped = movedWithoutGoogle();
    if (!skipped && arrivedFrom() !== 'moved') return;
    let cancelled = false;
    void existingAccount().then((account) => {
      if (cancelled) return;
      if (account && !account.isAnonymous) {
        setMovedWithoutGoogle(false);
        return;
      }
      setKind(skipped ? 'skipped' : 'welcome');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (kind === 'none' || !bannerPage(pathname)) return null;

  const signedIn = (result: 'linked' | 'switched') => {
    setMovedWithoutGoogle(false);
    forgetArrival();
    if (result === 'switched') {
      clearPlayerCaches();
      reloadCosmetics();
    }
    // Every page here was showing the browser's own player: start again as the Google one.
    location.reload();
  };

  const dismiss = () => {
    if (kind === 'skipped') setMovedWithoutGoogle(false);
    forgetArrival();
    setKind('none');
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pt-4">
      <div role="status" className="grid gap-2 rounded-box border border-primary/30 bg-base-200 p-3">
        <div className="flex items-start gap-2">
          <p className="flex-1 text-sm">
            {kind === 'welcome' ? (
              <>
                <strong>Welcome to pidoku.com.</strong> Sign in with the Google account you used on pidoku.web.app to pick up where you left off.
              </>
            ) : (
              <>
                <strong>Changed your mind?</strong> Your old streak and stats are still saved in this browser at pidoku.web.app. Go back there and sign in with Google, then sign in here with the
                same account, and nothing is lost.
              </>
            )}
          </p>
          <button type="button" className="btn btn-ghost btn-xs btn-square" aria-label={kind === 'skipped' ? "I really don't need it" : 'Dismiss'} title={kind === 'skipped' ? "I really don't need it" : 'Dismiss'} onClick={dismiss}>
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {/* Signing in here first would leave the old progress behind and end this reminder: back there first. */}
          {kind === 'skipped' ? (
            <a href={`${OLD_ORIGIN}/`} className="btn btn-primary btn-sm">
              Get my progress back <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          ) : (
            <GoogleButton className="btn btn-primary btn-sm" onDone={signedIn} />
          )}
        </div>
      </div>
    </div>
  );
}
