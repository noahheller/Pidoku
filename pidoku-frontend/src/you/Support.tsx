import { Coffee, ExternalLink, TriangleAlert } from 'lucide-react';
import { useRef, useState, type MouseEvent } from 'react';
import { Link, Navigate } from 'react-router';
import type { Account } from '../api/auth';
import { useAction } from '../api/useAction';
import { formatDay } from '../game/format';
import { createSupporterCode, type Player } from '../player/api';
import { KOFI_URL } from '../player/support';
import { usePlayer } from '../player/usePlayer';
import { Card } from '../ui/Card';
import { CopyButton } from '../ui/CopyButton';
import { ErrorText } from '../ui/ErrorText';
import { LoadStatus } from '../ui/LoadStatus';
import { Spinner } from '../ui/Spinner';
import { SubPage } from '../ui/SubPage';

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
          Supporter since {formatDay(player.supporterSince)}. Thank you! You have a badge on leaderboards, unlimited{' '}
          <Link to="/practice" className="link link-primary">
            practice drills
          </Link>
          , the combo lessons,{' '}
          <Link to="/me/stats/lab" className="link link-primary">
            the Lab
          </Link>
          , and everything under{' '}
          <Link to="/me/look" className="link link-primary">
            Look &amp; feel
          </Link>
          .
        </span>
      </p>
    );
  }
  if (kofiUrl === null) return null;
  return <SupportSteps kofiUrl={kofiUrl} anonymous={account?.isAnonymous ?? true} />;
}

/**
 * The tip only finds the player through the code in its message, so "Tip on Ko-fi" waits until
 * they have the code and copied it (with the button or by hand). Pressed before that, it says
 * which step is missing and points at its button instead of opening Ko-fi.
 */
function SupportSteps({ kofiUrl, anonymous }: { kofiUrl: string; anonymous: boolean }) {
  const [code, setCode] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const [copied, setCopied] = useState(false);
  const [tipBlocked, setTipBlocked] = useState(false);
  const getButton = useRef<HTMLButtonElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const canTip = code !== null && copied;

  const getCode = () => {
    setTipBlocked(false);
    run(() => createSupporterCode().then((created) => setCode(created.code)));
  };

  const tip = (e: MouseEvent<HTMLAnchorElement>) => {
    if (canTip) return;
    e.preventDefault();
    setTipBlocked(true);
    (code !== null ? copyButton : getButton).current?.focus();
  };

  return (
    <div className="grid gap-3">
      <div className="grid gap-1 text-sm text-base-content/70">
        <p>Pidoku is free and has no ads. If you enjoy it, a tip on Ko-fi helps pay for the servers. As a thank-you, you get:</p>
        <ul className="grid list-disc gap-1 pl-5">
          <li>
            A <Coffee className="inline size-3.5 text-secondary" aria-hidden="true" /> supporter badge on leaderboards
          </li>
          <li>
            Unlimited{' '}
            <Link to="/practice" className="link link-primary">
              practice drills
            </Link>
          </li>
          <li>Combo lessons</li>
          <li>The Lab and more controls for your stats</li>
          <li>
            Every{' '}
            <Link to="/me/look" className="link link-primary">
              theme, ink, digit style and celebration
            </Link>
          </li>
        </ul>
      </div>
      <ol className="list-decimal grid gap-1 pl-5 text-sm">
        <li>Get your code and copy it. It works once, for 30 days.</li>
        <li>Paste it into the message of your tip on Ko-fi, so Pidoku knows the tip is yours.</li>
        <li>Reload this page after about a minute to see your badge.</li>
      </ol>
      {anonymous && (
        <p className="flex items-start gap-2 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Sign in with Google under{' '}
            <Link to="/me/account" className="link">
              Account &amp; privacy
            </Link>{' '}
            first, or you'll lose your badge if this browser's data is cleared.
          </span>
        </p>
      )}

      {code !== null ? (
        <div className="grid gap-2 rounded-box bg-base-200 p-3" onCopy={() => setCopied(true)}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xl font-bold tracking-wider select-all" aria-label={`Your supporter code: ${code.split('').join(' ')}`}>
              {code}
            </span>
            <CopyButton ref={copyButton} text={code} label="Copy code" copied={copied} onCopied={() => setCopied(true)} className="btn btn-plain btn-sm ml-auto" />
          </div>
          <p className="text-xs text-base-content/60">Pidoku doesn't keep your name or email from Ko-fi.</p>
        </div>
      ) : (
        <button ref={getButton} type="button" className="btn btn-plain btn-sm w-fit" onClick={getCode} disabled={busy}>
          {busy && <Spinner />}
          Get my supporter code
        </button>
      )}
      <ErrorText>{error}</ErrorText>

      {tipBlocked && !canTip && (
        <p role="alert" className="flex items-start gap-2 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            {code !== null
              ? "Copy your code before you go. It has to be in your tip's message."
              : "Get your code and copy it before you go. It has to be in your tip's message."}
          </span>
        </p>
      )}
      <a href={kofiUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-secondary w-fit" onClick={tip}>
        <Coffee className="size-4" aria-hidden="true" /> Tip on Ko-fi <ExternalLink className="size-3.5" aria-hidden="true" />
      </a>
    </div>
  );
}
