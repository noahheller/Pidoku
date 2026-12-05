import { ArrowRight, BookOpen, CircleCheck, Coffee, Eye, Lock, Workflow } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { ApiError, completeCombo, fetchCombo } from '../api/client';
import { useLoad } from '../api/useLoad';
import { drillGame } from '../game/practice';
import { strategyName } from '../game/strategies';
import { comboLesson, gradeStage, type ComboBoard, type ComboLesson, type ComboStage } from '../practice/combos';
import { comboSubject, comboText, comboTitle } from '../practice/lessonText';
import { moveHighlight } from '../practice/lessons';
import { KOFI_URL } from '../support';
import { Board } from './Board';
import { DrillBoard } from './DrillBoard';
import { LessonIntro } from './LessonIntro';
import { PiSays } from './PiGuide';
import { useScrollToTop } from './useScrollToTop';
import { Card, Failed, Loading, SubPage } from './SubPage';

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
      {state.status === 'loaded' && <ComboSteps key={strategy} lesson={state.value} name={name} />}
    </SubPage>
  );
}

/** For a player who isn't a supporter: what a combo lesson is, and where to get it. */
function SupportersOnly({ strategy, name }: { strategy: string; name: string }) {
  return (
    <Card title={<><Lock className="size-5 text-secondary" aria-hidden="true" /> A lesson for supporters</>}>
      <p>
        Combo lessons are a thank-you for supporting Pidoku on Ko-fi: a technique, then the single it leaves, the way they come up in a real solve. The lesson on{' '}
        {comboSubject(name)} by itself is free.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {KOFI_URL !== null && (
          <Link to="/me/support" className="btn btn-secondary btn-sm">
            <Coffee className="size-4" aria-hidden="true" /> Support Pidoku
          </Link>
        )}
        <Link to={`/practice/${strategy}`} className="btn btn-plain btn-sm">
          <BookOpen className="size-4" aria-hidden="true" /> The {name} lesson
        </Link>
      </div>
    </Card>
  );
}

function ComboSteps({ lesson, name }: { lesson: ComboLesson; name: string }) {
  // 0: what it is; 1: the worked example; 2 on: the boards to try; then the end.
  const [index, setIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const tries = lesson.practice;
  const tryIndex = index - 2;
  const done = index >= 2 + tries.length;
  const text = comboText(name);
  useScrollToTop(index);

  useEffect(() => {
    if (done) completeCombo(lesson.strategy).catch(() => {});
  }, [done, lesson.strategy]);

  return (
    <>
      {!done && (
        <p className="text-sm text-base-content/60 tabular-nums" aria-label={`Step ${index + 1} of ${2 + tries.length}`}>
          {index + 1} / {2 + tries.length}
        </p>
      )}
      {index === 0 && (
        <Card title="How it works">
          <LessonIntro text={text} fallback={text.summary} />
          <button type="button" className="btn btn-primary btn-sm w-fit" onClick={() => setIndex(1)} autoFocus>
            See one <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </Card>
      )}
      {index === 1 && <ComboExample board={lesson.example} name={name} onNext={() => setIndex(2)} />}
      {tryIndex >= 0 && tryIndex < tries.length && (
        <section className="grid gap-3" aria-labelledby="try-title">
          <h2 id="try-title" className="text-lg font-semibold">
            Your turn ({tryIndex + 1} of {tries.length})
          </h2>
          <ComboTry key={tryIndex} board={tries[tryIndex]} subject={comboSubject(name)} onFinished={() => setFinished(true)} />
          {finished && (
            <button
              type="button"
              className="btn btn-primary btn-sm w-fit"
              onClick={() => {
                setFinished(false);
                setIndex(index + 1);
              }}
              autoFocus
            >
              {tryIndex + 1 < tries.length ? 'Next board' : 'Finish'} <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          )}
        </section>
      )}
      {done && (
        <Card title={<><CircleCheck className="size-5 text-success" aria-hidden="true" /> Combo done</>}>
          <p>In a real puzzle, after every elimination, look for the single it left before hunting for the next pattern.</p>
          <Link to="/practice" className="btn btn-primary btn-sm w-fit">
            All techniques
          </Link>
        </Card>
      )}
    </>
  );
}

/** The worked example: the technique marked on its board, then the single it leaves on the next. */
function ComboExample({ board, name, onNext }: { board: ComboBoard; name: string; onNext: () => void }) {
  return (
    <section className="grid gap-3" aria-labelledby="example-title">
      <h2 id="example-title" className="text-lg font-semibold">
        An example
      </h2>
      <ExampleStage heading={`1. The ${name}`} stage={board.first} keepNotes={false} />
      <ExampleStage heading="2. The single it leaves" stage={board.then} keepNotes />
      <button type="button" className="btn btn-primary btn-sm w-fit" onClick={onNext} autoFocus>
        Try for yourself <ArrowRight className="size-4" aria-hidden="true" />
      </button>
    </section>
  );
}

function ExampleStage({ heading, stage, keepNotes }: { heading: string; stage: ComboStage; keepNotes: boolean }) {
  const state = useMemo(() => drillGame(stage, stage.strategy, keepNotes), [stage, keepNotes]);
  return (
    <div className="grid gap-2">
      <h3 className="font-semibold">{heading}</h3>
      <PiSays>{stage.step.text}</PiSays>
      <div className="flex justify-center">
        <Board state={state} onSelect={() => {}} highlight={moveHighlight(stage.size, stage.step)} />
      </div>
    </div>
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
