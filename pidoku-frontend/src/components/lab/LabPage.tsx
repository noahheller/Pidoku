import { Coffee, FlaskConical, Lock } from 'lucide-react';
import { Link } from 'react-router';
import { fetchDigits, fetchSolves } from '../../api/client';
import { useLoad } from '../../api/useLoad';
import { KOFI_URL } from '../../support';
import { Card, LoadStatus, SubPage } from '../SubPage';
import { DigitCards } from './DigitCards';
import { PiFromSolvesCard, PiWalkCard, PracticeCards } from './SolveCards';

/**
 * `/me/stats/lab`, for supporters: maths on the player's own solves, for fun. The first cards go by
 * every puzzle they've finished, the last by the solves kept digit by digit. It describes and never
 * advises (docs/ROADMAP.md, "Rules for comparing with the solver"), and says so when it can't tell.
 */
export function LabPage() {
  const { state, reload } = useLoad('solves', fetchSolves);
  const supporter = state.status === 'loaded' && state.value.supporter;
  return (
    <SubPage back={{ to: '/me/stats', label: 'Your stats' }} icon={FlaskConical} title="The Lab">
      <LoadStatus state={state} onRetry={reload} />
      {state.status === 'loaded' && !supporter && <SupportersOnly />}
      {state.status === 'loaded' && supporter && (
        <>
          <p className="text-sm text-base-content/70">Maths on your own solves, mostly for the fun of it. Only you see it, and it never changes your rank.</p>
          <PiFromSolvesCard solves={state.value.solves} />
          <PiWalkCard solves={state.value.solves} />
          <PracticeCards solves={state.value.solves} />
          <Digits />
        </>
      )}
    </SubPage>
  );
}

function Digits() {
  const { state, reload } = useLoad('digits', fetchDigits);
  return (
    <>
      <LoadStatus state={state} onRetry={reload} />
      {state.status === 'loaded' && <DigitCards solves={state.value.solves} />}
    </>
  );
}

/** For a player who followed a link here without a supporter badge. */
function SupportersOnly() {
  return (
    <Card title={<><Lock className="size-5 text-secondary" aria-hidden="true" /> For supporters</>}>
      <p>
        The Lab does maths on your own solves: your learning curve, the odds of beating a time, a drawing of every digit you&apos;ve written, and an estimate of π from nothing but your solve times. It&apos;s a thank-you for
        supporting Pidoku on Ko-fi.
      </p>
      {KOFI_URL !== null && (
        <Link to="/me/support" className="btn btn-secondary btn-sm w-fit">
          <Coffee className="size-4" aria-hidden="true" /> Support Pidoku
        </Link>
      )}
    </Card>
  );
}
