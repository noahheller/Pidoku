import { Coffee, Compass, Dumbbell, Hourglass, Lock, Mountain, Trophy } from 'lucide-react';
import { Link } from 'react-router';
import { ApiError, fetchPatterns, type PlayerPatterns, type TechniquePattern } from '../api/client';
import { useLoad } from '../api/useLoad';
import { capitalize } from '../game/format';
import { countedText, earlyText, exampleLabel, heldUpInOrder, heldUpText, leftOutText, lessonLink, MIN_PUZZLES, MIN_TIMES, techniques, viewOf, winsInOrder, winText } from '../game/patterns';
import { KOFI_URL } from '../support';
import { Card, LoadStatus, SubPage } from './SubPage';

/**
 * `/me/patterns`, for supporters: across the solves kept in their account, the techniques they get
 * past on their own (first), then those that keep holding them up, each with its lesson and a solve
 * or two to check it against. It's the only part of the comparison that says anything about the
 * player rather than one solve, so the server sends only what's past its evidence bar, and the page
 * says plainly when that's nothing.
 */
export function PatternsPage() {
  const { state, reload } = useLoad('patterns', fetchPatterns);
  const locked = state.status === 'failed' && state.error instanceof ApiError && state.error.status === 403;
  return (
    <SubPage back={{ to: '/me', label: 'You' }} icon={Compass} title="Your patterns">
      {locked ? <SupportersOnly /> : <LoadStatus state={state} onRetry={reload} />}
      {state.status === 'loaded' && <Patterns patterns={state.value} />}
    </SubPage>
  );
}

/** For a player who followed a link here without a supporter badge. */
function SupportersOnly() {
  return (
    <Card title={<><Lock className="size-5 text-secondary" aria-hidden="true" /> For supporters</>}>
      <p>
        Your patterns look across many of your solves for the techniques you get past on your own, and any that keep holding you up. They&apos;re a thank-you for supporting Pidoku on Ko-fi, and go by solves
        finished while you have a supporter badge.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {KOFI_URL !== null && (
          <Link to="/me/support" className="btn btn-secondary btn-sm">
            <Coffee className="size-4" aria-hidden="true" /> Support Pidoku
          </Link>
        )}
        <Link to="/practice" className="btn btn-plain btn-sm">
          <Dumbbell className="size-4" aria-hidden="true" /> The lessons are free
        </Link>
      </div>
    </Card>
  );
}

function Patterns({ patterns }: { patterns: PlayerPatterns }) {
  const view = viewOf(patterns);
  const leftOut = leftOutText(patterns);
  const early = earlyText(patterns);
  if (view === 'none') {
    return (
      <Card>
        <p>There are no solves in your account to go by yet. Each puzzle you finish as a supporter is kept from here on, and this page looks across them.</p>
        <Link to="/" className="btn btn-primary btn-sm w-fit">
          Play a puzzle
        </Link>
      </Card>
    );
  }
  return (
    <>
      {view === 'early' && (
        <Card title="Not enough solves to tell yet">
          <p>
            A few solves can make anything look like a pattern. A technique is only counted here once it has come up {MIN_TIMES} times, in {MIN_PUZZLES} puzzles or more, and most puzzles up to medium
            need nothing past the singles.
          </p>
        </Card>
      )}
      {early && (
        <p className="alert alert-soft alert-info">
          <Hourglass className="size-5" aria-hidden="true" />
          <span className="text-base-content">
            <strong>Early days:</strong> {early}
          </span>
        </p>
      )}
      {patterns.wins.length > 0 && (
        <Card title={<><Trophy className="size-5 text-success" aria-hidden="true" /> What you get past on your own</>}>
          <ul className="grid gap-3" aria-label="What you get past on your own">
            {winsInOrder(patterns.wins).map((t) => (
              <li key={t.strategy} className="grid gap-0.5 text-sm">
                <span className="font-semibold">{capitalize(techniques(t.strategy))}</span>
                <span className="text-base-content/70">{winText(t)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {patterns.heldUpBy.length > 0 && (
        <Card title={<><Mountain className="size-5 text-primary" aria-hidden="true" /> What keeps holding you up</>}>
          <ul className="grid gap-5" aria-label="What keeps holding you up">
            {heldUpInOrder(patterns.heldUpBy).map((t) => (
              <HeldUp key={t.strategy} pattern={t} />
            ))}
          </ul>
        </Card>
      )}
      {(view === 'wins' || view === 'clear') && (
        <Card>
          <p>{view === 'wins' ? 'Nothing else stands out: no' : 'Nothing stands out: no'} technique clearly holds you up more than others about as hard, going by these solves.</p>
        </Card>
      )}
      <div className="grid gap-1 text-sm text-base-content/70">
        {patterns.counted > 0 && <p>{countedText(patterns)}</p>}
        {leftOut.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <HowItWorks />
      </div>
    </>
  );
}

/** One technique that keeps holding the player up: the counts, its lesson, and solves to check it against. */
function HeldUp({ pattern }: { pattern: TechniquePattern }) {
  const lesson = lessonLink(pattern.strategy);
  return (
    <li className="grid gap-2 text-sm">
      <p>{heldUpText(pattern)}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {lesson && (
          <Link to={lesson.to} className="btn btn-primary btn-sm">
            <Dumbbell className="size-4" aria-hidden="true" /> {lesson.label}
          </Link>
        )}
        {pattern.examples.length > 0 && (
          <span className="flex flex-wrap gap-x-2 text-base-content/70">
            Where it did:
            {pattern.examples.map((e) => (
              <Link key={e.shareCode} to={`/p/${e.shareCode}/breakdown`} className="link link-primary">
                {exampleLabel(e)}
              </Link>
            ))}
          </span>
        )}
      </div>
    </li>
  );
}

function HowItWorks() {
  return (
    <details className="text-xs text-base-content/60">
      <summary className="cursor-pointer">How this is worked out</summary>
      <p className="mt-1">
        A technique came up when the singles had run out and the digit you wrote next needed it, and nothing else. It held you up if you took a hint there, or were stuck well past what counts as
        stuck in that solve: at least a minute, and four times your usual. A long think short of that counts for neither side, and so does a digit written after a wrong one. Moments you said you weren&apos;t stuck at
        are never counted against you.
      </p>
      <p className="mt-1">
        A technique is listed only when it held you up more than half the time, and clearly more than others about as hard did on puzzles of the same difficulty, played the same way (with notes filled in
        across the board, or without). One you&apos;ve gotten past the last few times isn&apos;t. The hardest techniques, X-Wings and W-Wings, have hardly anything as hard to be compared with, so don&apos;t expect them here.
      </p>
      <p className="mt-1">
        It goes by up to 100 of your latest solves, the first time you solved each puzzle, and leaves out races. We see when each digit went in, not what you were looking at, so check it against the
        solves themselves.
      </p>
    </details>
  );
}
