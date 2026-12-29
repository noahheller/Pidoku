import { ArrowRight, BookOpen, Lock, Repeat, Target } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { ApiError } from '../api/http';
import { useLoad } from '../api/useLoad';
import { strategyName } from '../game/strategies';
import { Card } from '../ui/Card';
import { Failed, Loading } from '../ui/LoadStatus';
import { SubPage } from '../ui/SubPage';
import { answerDrill, DrillLimitError, hintDrill, revealDrill, startDrill } from './api';
import { DrillBoard } from './DrillBoard';
import { lessonFor } from './lessons';
import { drillsLeftText, FREE_DRILLS, nextDrillText, techniqueNoun } from './practice';
import { UnlimitedDrillsLink } from './UnlimitedDrillsLink';
import { useScrollToTop } from './useScrollToTop';

/** `/practice/{strategy}/drill`: drills of the technique, one after another. */
export function DrillPage() {
  const { strategy = '' } = useParams();
  if (!lessonFor(strategy)) return <Navigate to="/practice" replace />;
  // Keyed so moving to another technique starts over: loading, and a late answer for the
  // previous technique's drill lands on the unmounted one.
  return <DrillSession key={strategy} strategy={strategy} />;
}

function DrillSession({ strategy }: { strategy: string }) {
  const { state, reload: next } = useLoad(strategy, () => startDrill(strategy));
  const drill = state.status === 'loaded' ? state.value : null;
  // The last drill solved or given up on: the one on screen, until the next comes.
  const [finished, setFinished] = useState<number | null>(null);
  useScrollToTop(drill?.attemptId ?? null);

  const name = strategyName(strategy) ?? strategy;

  return (
    <SubPage back={{ to: '/practice', label: 'Practice' }} icon={Target} title={`${name} drill`}>
      {state.status === 'loading' && <Loading />}
      {state.status === 'failed' && <NoDrill strategy={strategy} name={name} error={state.error} message={state.message} onRetry={next} />}
      {drill && (
        <>
          {drill.repeat && (
            <p className="flex items-center gap-2 text-sm text-base-content/70">
              <Repeat className="size-4 shrink-0" aria-hidden="true" /> You've done every {techniqueNoun(name)} drill there is, so here's one you've seen.
            </p>
          )}
          <DrillBoard
            key={drill.attemptId}
            def={{ size: drill.size, board: drill.board, notes: drill.notes, solution: null }}
            strategy={strategy}
            area={drill.area}
            hint={async (level) => (await hintDrill(drill.attemptId, level)).explanation}
            initialHints={drill.hintsUsed}
            grade={async (answer) => {
              const result = await answerDrill(drill.attemptId, answer.kind === 'place' ? { cell: answer.cell, digit: answer.digit } : { eliminations: answer.eliminations });
              return { verdict: result.verdict === 'REVEALED' ? 'WRONG' : result.verdict, move: result.explanation };
            }}
            reveal={async () => (await revealDrill(drill.attemptId)).explanation ?? null}
            onFinished={() => setFinished(drill.attemptId)}
          />
          {finished === drill.attemptId && <AfterDrill drillsLeft={drill.drillsLeft} onNext={next} />}
        </>
      )}
    </SubPage>
  );
}

/** Why there's no drill: none left today, none of the technique yet, its lesson isn't done, or something went wrong. */
function NoDrill({ strategy, name, error, message, onRetry }: { strategy: string; name: string; error: unknown; message: string; onRetry: () => void }) {
  if (error instanceof DrillLimitError) return <LimitCard nextDrillAt={error.nextDrillAt} strategy={strategy} />;
  const status = error instanceof ApiError ? error.status : null;
  if (status === 404) {
    return (
      <Card>
        <p>There are no {techniqueNoun(name)} drills yet. They come from new puzzles, so check back soon.</p>
        <Link to={`/practice/${strategy}`} className="btn btn-plain btn-sm w-fit">
          <BookOpen className="size-4" aria-hidden="true" /> The lesson
        </Link>
      </Card>
    );
  }
  if (status === 403) {
    return (
      <Card title={<><Lock className="size-5 text-primary" aria-hidden="true" /> Finish the lesson first</>}>
        <p>{name} drills open once you've done its lesson: what to look for, a worked example, and three boards to try.</p>
        <Link to={`/practice/${strategy}`} className="btn btn-primary btn-sm w-fit">
          <BookOpen className="size-4" aria-hidden="true" /> The lesson
        </Link>
      </Card>
    );
  }
  return <Failed message={message} onRetry={onRetry} />;
}

/** After a drill: the next one, or (with no free ones left) when the next comes. */
function AfterDrill({ drillsLeft, onNext }: { drillsLeft: number | null; onNext: () => void }) {
  if (drillsLeft === 0) {
    return (
      <Card>
        <p>That was your last free drill for now. Lessons are always free.</p>
        <UnlimitedDrillsLink />
        <button type="button" className="btn btn-plain btn-sm w-fit" onClick={onNext}>
          Next drill <ArrowRight className="size-4" aria-hidden="true" />
        </button>
      </Card>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="btn btn-primary btn-sm" onClick={onNext} autoFocus>
        Next drill <ArrowRight className="size-4" aria-hidden="true" />
      </button>
      {drillsLeft !== null && <span className="text-sm text-base-content/60">{drillsLeftText(drillsLeft, FREE_DRILLS)}</span>}
    </div>
  );
}

function LimitCard({ nextDrillAt, strategy }: { nextDrillAt: string; strategy: string }) {
  return (
    <Card title={<><Target className="size-5 text-primary" aria-hidden="true" /> That's your free drills for now</>}>
      <p>
        Everyone gets {FREE_DRILLS} drills a day. The next one comes {nextDrillText(nextDrillAt)}. Lessons are always free, so you can go over the technique again in the meantime.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Link to={`/practice/${strategy}`} className="btn btn-plain btn-sm">
          <BookOpen className="size-4" aria-hidden="true" /> The lesson
        </Link>
        <UnlimitedDrillsLink />
      </div>
    </Card>
  );
}
