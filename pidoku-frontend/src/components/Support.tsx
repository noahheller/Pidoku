import { Check, Coffee, Copy, ExternalLink, TriangleAlert } from 'lucide-react';
import { useRef, useState, type MouseEvent } from 'react';
import { Link, Navigate } from 'react-router';
import type { Account } from '../api/auth';
import { createSupporterCode, errorMessage, type Player, type SupporterCode } from '../api/client';
import { FREE_DRILLS } from '../game/practice';
import { KOFI_URL } from '../support';
import { Card, LoadStatus, SubPage } from './SubPage';
import { usePlayer } from './usePlayer';

/** `/me/support`. Back to `/me` when there's nothing to show: no Ko-fi page set, and not a supporter. */
export function SupportPage() {
  const { state, reload } = usePlayer();
  if (state.status === 'loaded' && state.player.supporterSince === null && KOFI_URL === null) return <Navigate to="/me" replace />;
  return (
    <SubPage back={{ to: '/me', label: 'You' }} icon={Coffee} title="Support Pidoku">
      <LoadStatus state={state} onRetry={reload} />
      {state.status === 'loaded' && (
        <Card>
          <SupportSection player={state.player} account={state.account} />
        </Card>
      )}
    </SubPage>
  );
}

/**
 * A tip on Ko-fi with the player's single-use code in its message gives them a supporter badge on
 * leaderboards, unlimited practice drills, the combo lessons, the Lab and the supporter looks (LookAndFeel). The code is how the tip finds the
 * player: Ko-fi's details about the payer (name, email) are never kept.
 */
export function SupportSection({ player, account, kofiUrl = KOFI_URL }: { player: Player; account: Account | null; kofiUrl?: string | null }) {
  if (player.supporterSince !== null) {
    return (
      <p className="flex items-center gap-2 text-sm">
        <Coffee className="size-4 shrink-0 text-secondary" aria-hidden="true" />
        <span>
          Supporter since {new Date(player.supporterSince).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}. Thank you! Your badge shows next to your name on
          leaderboards, you have unlimited{' '}
          <Link to="/practice" className="link link-primary">
            practice drills
          </Link>{' '}
          and the combo lessons,{' '}
          <Link to="/me/stats/lab" className="link link-primary">
            the Lab
          </Link>
          , and every theme, ink, digit style and celebration under{' '}
          <Link to="/me/look" className="link link-primary">
            Look &amp; feel
          </Link>{' '}
          is yours.
        </span>
      </p>
    );
  }
  if (kofiUrl === null) return null;
  return <SupportSteps kofiUrl={kofiUrl} anonymous={account?.isAnonymous ?? true} />;
}

type CodeState = { status: 'none' } | { status: 'loading' } | { status: 'ready'; code: SupporterCode } | { status: 'failed'; message: string };

/**
 * The tip only finds the player through the code in its message, so "Tip on Ko-fi" waits until
 * they've got the code and copied it (with the button or by hand). Pressed before that, it says
 * which step is missing and points at its button instead of opening Ko-fi.
 */
function SupportSteps({ kofiUrl, anonymous }: { kofiUrl: string; anonymous: boolean }) {
  const [state, setState] = useState<CodeState>({ status: 'none' });
  const [copied, setCopied] = useState(false);
  const [tipBlocked, setTipBlocked] = useState(false);
  const getButton = useRef<HTMLButtonElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const canTip = state.status === 'ready' && copied;

  const getCode = () => {
    setState({ status: 'loading' });
    setCopied(false);
    setTipBlocked(false);
    createSupporterCode()
      .then((code) => setState({ status: 'ready', code }))
      .catch((e: unknown) => setState({ status: 'failed', message: errorMessage(e) }));
  };
  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTipBlocked(false);
    } catch {
      // No clipboard access: the code is on screen to copy by hand.
    }
  };

  const tip = (e: MouseEvent<HTMLAnchorElement>) => {
    if (canTip) return;
    e.preventDefault();
    setTipBlocked(true);
    (state.status === 'ready' ? copyButton : getButton).current?.focus();
  };

  return (
    <div className="grid gap-3">
      <p className="text-sm text-base-content/70">
        Pidoku is free and has no ads. If you enjoy it, a tip on Ko-fi helps pay for the servers. You get a <Coffee className="inline size-3.5 text-secondary" aria-hidden="true" /> supporter
        badge next to your name on leaderboards, unlimited{' '}
        <Link to="/practice" className="link link-primary">
          practice drills
        </Link>{' '}
        (everyone gets {FREE_DRILLS} a day, and the lessons are free), the combo lessons (a technique, then the single it leaves), controls for your stats and the Lab (maths on your own solves), and all the board themes, inks, digit styles and solve celebrations under{' '}
        <Link to="/me/look" className="link link-primary">
          Look &amp; feel
        </Link>
        . None of it changes your rank.
      </p>
      <ol className="list-decimal grid gap-1 pl-5 text-sm">
        <li>Get your code (it works once, for 30 days) and copy it.</li>
        <li>Paste it into the message of your tip on Ko-fi. Without it, the tip can't find you.</li>
        <li>Your badge and the rest appear once Ko-fi tells us about the tip, usually within a minute. Reload this page to see them.</li>
      </ol>
      {anonymous && (
        <p className="flex items-start gap-2 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            You're playing without a Google account, so clearing this browser's data loses your badge. Sign in with Google under{' '}
            <Link to="/me/account" className="link">
              Account &amp; privacy
            </Link>{' '}
            first to keep it.
          </span>
        </p>
      )}

      {state.status === 'ready' ? (
        <div
          className="grid gap-2 rounded-box bg-base-200 p-3"
          onCopy={() => {
            setCopied(true);
            setTipBlocked(false);
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xl font-bold tracking-wider select-all" aria-label={`Your supporter code: ${state.code.code.split('').join(' ')}`}>
              {state.code.code}
            </span>
            <button ref={copyButton} type="button" className="btn btn-plain btn-sm ml-auto" onClick={() => copy(state.code.code)}>
              {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy code'}
            </button>
          </div>
          <p className="text-xs text-base-content/60">Only the code links your tip to you: Pidoku keeps nothing Ko-fi knows about you, such as your name or email.</p>
        </div>
      ) : (
        <button ref={getButton} type="button" className="btn btn-plain btn-sm w-fit" onClick={getCode} disabled={state.status === 'loading'}>
          {state.status === 'loading' && <span className="loading loading-spinner loading-xs" aria-hidden="true" />}
          Get my supporter code
        </button>
      )}
      {state.status === 'failed' && (
        <p role="alert" className="text-sm text-error">
          {state.message}
        </p>
      )}

      {tipBlocked && !canTip && (
        <p role="alert" className="flex items-start gap-2 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            {state.status === 'ready'
              ? "Copy your code first, then paste it into the message of your tip. Without it, the tip can't find you."
              : "Get your supporter code and copy it first, then paste it into the message of your tip. Without it, the tip can't find you."}
          </span>
        </p>
      )}
      <a href={kofiUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-secondary w-fit" onClick={tip}>
        <Coffee className="size-4" aria-hidden="true" /> Tip on Ko-fi <ExternalLink className="size-3.5" aria-hidden="true" />
      </a>
    </div>
  );
}
