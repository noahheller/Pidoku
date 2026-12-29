import { ArrowRight, BookOpen, CircleCheck, Eye, Workflow } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { ApiError } from '../api/http';
import { useLoad } from '../api/useLoad';
import { strategyName } from '../game/strategies';
import { SupporterCard } from '../player/SupporterCard';
import { Card } from '../ui/Card';
import { Failed, Loading } from '../ui/LoadStatus';
import { SubPage } from '../ui/SubPage';
import { completeCombo, fetchCombo } from './api';
import { comboLesson, gradeStage, type ComboBoard } from './combos';
import { DrillBoard } from './DrillBoard';
import { LessonFlow, WorkedExample } from './LessonFlow';
import { LessonIntro } from './LessonIntro';
import { comboSubject, comboText, comboTitle } from './lessonText';
import { useScrollToTop } from './useScrollToTop';

/**
 * `/practice/combos/{strategy}`: a combo lesson, a thank-you for supporters. An elimination
 * technique, then the single it leaves: what to look for, a worked example, and three boards to
 * try, each in two stages. The boards come from the API, which only hands them to supporters;
 * anyone else gets a card saying what it is.
 */
export function ComboPage() {
  const { strategy = '' } = useParams();
  const { state, reload } = useLoad(strategy, (signal) => fetchCombo(strategy, signal).then(comboLesson));
  const name = strategyName(strategy);
  if (name === null) return <Navigate to="/practice" replace />;
  const text = comboText(name);

  return (
    <SubPage back={{ to: '/practice', label: 'Practice' }} icon={Workflow} title={comboTitle(name)}>
      {state.status === 'loading' && <Loading />}
      {state.status === 'failed' &&
        (state.error instanceof ApiError && state.error.status === 403 ? (
          <SupportersOnly strategy={strategy} name={name} />
        ) : state.error instanceof ApiError && (state.error.status === 404 || state.error.status === 400) ? (
          <Navigate to="/practice" replace />
        ) : (
          <Failed message={state.message} onRetry={reload} />
        ))}
      {state.status === 'loaded' && (
        <LessonFlow
          key={strategy}
          intro={<LessonIntro text={text} fallback={text.summary} />}
          example={<ComboExample board={state.value.example} name={name} />}
          boards={state.value.practice.length}
          board={(index, onFinished) => <ComboTry board={state.value.practice[index]} subject={comboSubject(name)} onFinished={onFinished} />}
          done={<ComboDone strategy={state.value.strategy} />}
        />
      )}
    </SubPage>
  );
}

/** For a player who isn't a supporter: what a combo lesson is, and where to get it. */
function SupportersOnly({ strategy, name }: { strategy: string; name: string }) {
  return (
    <SupporterCard
      title="A lesson for supporters"
      more={
        <Link to={`/practice/${strategy}`} className="btn btn-plain btn-sm">
          <BookOpen className="size-4" aria-hidden="true" /> The {name} lesson
        </Link>
      }
    >
      Combo lessons are a thank-you for supporting Pidoku on Ko-fi: a technique, then the single it leaves, the way they come up in a real solve. The lesson on {comboSubject(name)} by itself is free.
    </SupporterCard>
  );
}

/** The worked example: the technique marked on its board, then the single it leaves on the next. */
function ComboExample({ board, name }: { board: ComboBoard; name: string }) {
  return (
    <>
      <div className="grid gap-2">
        <h3 className="font-semibold">1. The {name}</h3>
        <WorkedExample board={board.first} strategy={board.first.strategy} />
      </div>
      <div className="grid gap-2">
        <h3 className="font-semibold">2. The single it leaves</h3>
        <WorkedExample board={board.then} strategy={board.then.strategy} keepNotes />
      </div>
    </>
  );
}

/** The end. Nothing waits for the record of it, so nothing's said if it can't be saved. */
function ComboDone({ strategy }: { strategy: string }) {
  useEffect(() => {
    completeCombo(strategy).catch(() => {});
  }, [strategy]);
  return (
    <Card title={<><CircleCheck className="size-5 text-success" aria-hidden="true" /> Combo done</>}>
      <p>In a real puzzle, after every elimination, look for the single it left before hunting for the next pattern.</p>
      <Link to="/practice" className="btn btn-primary btn-sm w-fit">
        All techniques
      </Link>
    </Card>
  );
}

/**
 * One board to try, in two stages: the technique on the solver's notes, then (once it's found or
 * shown) the same board without its candidates, where the player finds the single it left.
 */
function ComboTry({ board, subject, onFinished }: { board: ComboBoard; subject: string; onFinished: () => void }) {
  const [stage, setStage] = useState<'first' | 'firstDone' | 'then'>('first');
  // Up to the second stage's instructions; not on finding the first, whose explanation sits by the board.
  useScrollToTop(stage === 'then');
  return (
    <div className="grid gap-3">
      {stage !== 'then' ? (
        <>
          <h3 className="font-semibold">1. Find {subject}</h3>
          <DrillBoard
            def={board.first}
            strategy={board.first.strategy}
            area={board.first.step.units}
            hint={async () => board.first.step}
            grade={gradeStage(board.first)}
            reveal={async () => board.first.step}
            onFinished={() => setStage('firstDone')}
          />
          {stage === 'firstDone' && (
            <button type="button" className="btn btn-primary btn-sm w-fit" onClick={() => setStage('then')} autoFocus>
              Now find the single <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          )}
        </>
      ) : (
        <>
          <h3 className="font-semibold">2. Find the single it left</h3>
          <p className="flex items-start gap-1.5 text-sm text-base-content/70">
            <Eye className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Those candidates are out of the notes now: the dashed cells lost one. Somewhere there's a cell with one note left, or a digit with one place left in a row, column or box.
          </p>
          <DrillBoard
            key="then"
            def={board.then}
            strategy={board.then.strategy}
            keepNotes
            cleared={[...new Set(board.first.step.eliminations.map((e) => e.cell))]}
            hint={async () => board.then.step}
            grade={gradeStage(board.then)}
            reveal={async () => board.then.step}
            onFinished={onFinished}
          />
        </>
      )}
    </div>
  );
}
