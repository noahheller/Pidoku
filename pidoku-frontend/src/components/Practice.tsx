import { ArrowRight, BookOpen, CircleCheck, Coffee, Dumbbell, Eye, Infinity as Unlimited, Lock, Repeat, RotateCw, Target, Workflow } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import {
  answerDrill,
  ApiError,
  completeLesson,
  DrillLimitError,
  errorMessage,
  fetchPractice,
  hintDrill,
  revealDrill,
  startDrill,
  type ApiDrill,
  type Practice,
  type PracticeCombo,
  type PracticeTechnique,
} from '../api/client';
import { drillGame, drillsLeftText, FREE_DRILLS, gradeLocally, nextDrillText, placesDigits, techniqueNoun, type DrillAnswer } from '../game/practice';
import { isPracticeIntroSeen } from '../game/storage';
import { strategyInfo, strategyName } from '../game/strategies';
import { lessonFor, LESSONS, moveHighlight, TIERS, type Lesson, type LessonBoard } from '../practice/lessons';
import { comboText, comboTitle, lessonText } from '../practice/lessonText';
import { KOFI_URL } from '../support';
import { Board } from './Board';
import { DrillBoard } from './DrillBoard';
import { LessonBadge } from './LessonBadge';
import { LessonIntro } from './LessonIntro';
import { PiSays } from './PiGuide';
import { useScrollToTop } from './useScrollToTop';
import { Card, Failed, Loading, SubPage } from './SubPage';

export { ComboPage } from './ComboLesson';
export { PracticeIntroPage } from './PracticeIntro';

/**
 * Practice mode. Every technique has a free lesson (bundled, works offline): what to look for, a
 * worked example, and three boards to try. Then drills from the API: boards from real puzzles
 * where the next move needs the technique, {@link FREE_DRILLS} in any 24 hours, unlimited for
 * supporters.
 */

type Load<T> = { status: 'loading' } | { status: 'loaded'; value: T } | { status: 'failed'; message: string };

function usePractice() {
  const [state, setState] = useState<Load<Practice>>({ status: 'loading' });
  // Starts out loading, so only a retry needs to say so.
  const load = useCallback((signal?: AbortSignal) => {
    fetchPractice(signal)
      .then((value) => setState({ status: 'loaded', value }))
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setState({ status: 'failed', message: errorMessage(e) });
      });
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);
  return {
    state,
    reload: () => {
      setState({ status: 'loading' });
      load();
    },
  };
}

/** `/practice`: every technique with a lesson, by tier, with the player's progress. */
export function PracticePage() {
  const { state, reload } = usePractice();
  const progress = useMemo(() => {
    const byStrategy = new Map<string, PracticeTechnique>();
    if (state.status === 'loaded') for (const t of state.value.techniques) byStrategy.set(t.strategy, t);
    return byStrategy;
  }, [state]);

  return (
    <SubPage back={{ to: '/', label: 'Puzzles' }} icon={Dumbbell} title="Practice">
      <p className="text-base-content/70">
        Learn strategies to solve Pidoku puzzles. These strategies are not just how to solve them they are also used in rating the difficuly of the puzzles. Knowing the stratgies can help you figure out what you are up against and what to expect.
      </p>
      <p className="text-base-content/70">
        Each lesson is free and provides: what to look for, a worked example, and three boards to try. Each lesson also has drills which are boards from
        real puzzles where the next move needs the technique. Finish a lesson to unlock its drills.
      </p>
      <IntroLink />
      {state.status === 'loading' && <Loading />}
      {state.status === 'failed' && <Failed message={`${state.message} Lessons still work; drills need the server.`} onRetry={reload} />}
      {state.status === 'loaded' && <Allowance practice={state.value} />}
      {TIERS.map((tier) => {
        const lessons = LESSONS.filter((l) => l.tier === tier.id);
        if (lessons.length === 0) return null;
        return (
          <section key={tier.id} className="grid gap-2" aria-labelledby={`tier-${tier.id}`}>
            <h2 id={`tier-${tier.id}`} className="text-sm font-semibold tracking-wide text-base-content/60 uppercase">
              {tier.label}
            </h2>
            {lessons.map((lesson) => (
              <TechniqueCard key={lesson.strategy} lesson={lesson} progress={progress.get(lesson.strategy) ?? null} drillsKnown={state.status === 'loaded'} />
            ))}
          </section>
        );
      })}
      {state.status === 'loaded' && state.value.combos.length > 0 && <Combos practice={state.value} />}
    </SubPage>
  );
}

/**
 * The combo lessons: open to supporters, listed with a lock for everyone else so they know what
 * supporting gets them.
 */
function Combos({ practice }: { practice: Practice }) {
  return (
    <section className="grid gap-2" aria-labelledby="combos-title">
      <h2 id="combos-title" className="flex items-center gap-2 text-sm font-semibold tracking-wide text-base-content/60 uppercase">
        Combos
        <span className="badge badge-soft badge-secondary badge-sm gap-1 normal-case tracking-normal">
          <Coffee className="size-3" aria-hidden="true" /> Supporters
        </span>
      </h2>
      <p className="text-sm text-base-content/70">
        In a real solve, a single strategy rarely is enough. Most of the time an elimination technique is useful because it often leaves a single. Each combo lesson is a technique, followed by the single it leaves.
        {!practice.supporter && ' Thank-you for supporting Pidoku.'}
      </p>
      {!practice.supporter && KOFI_URL !== null && (
        <Link to="/me/support" className="link link-secondary inline-flex w-fit items-center gap-1 text-sm">
          <Coffee className="size-3.5" aria-hidden="true" /> Support Pidoku to unlock them
        </Link>
      )}
      <ul className="grid gap-2 sm:grid-cols-2">
        {practice.combos.map((combo) => (
          <ComboCard key={combo.strategy} combo={combo} open={practice.supporter} />
        ))}
      </ul>
    </section>
  );
}

function ComboCard({ combo, open }: { combo: PracticeCombo; open: boolean }) {
  const name = strategyName(combo.strategy) ?? combo.strategy;
  const tier = TIERS.find((t) => t.id === combo.tier)?.label;
  const body = (
    <span className="card-body flex-row items-center gap-3 p-3">
      {open ? <Workflow className="size-5 shrink-0 text-secondary" aria-hidden="true" /> : <Lock className="size-5 shrink-0 text-base-content/40" aria-hidden="true" />}
      <span className="grid flex-1 gap-0.5">
        <span className="font-semibold">{comboTitle(name)}</span>
        <span className="text-xs text-base-content/60">
          {tier}
          {combo.done && ' · done'}
        </span>
      </span>
      {combo.done && <CircleCheck className="size-4 shrink-0 text-success" aria-label="Done" />}
      {open && <ArrowRight className="size-4 shrink-0" aria-hidden="true" />}
    </span>
  );
  return (
    <li>
      {open ? (
        <Link to={`/practice/combos/${combo.strategy}`} className="card border border-base-300 bg-base-100 shadow-sm transition-colors hover:bg-base-200" title={comboText(name).summary}>
          {body}
        </Link>
      ) : (
        <span className="card border border-base-300 bg-base-200/50" title="For supporters">
          {body}
        </span>
      )}
    </li>
  );
}

/** "Start here" until the player has been through Reading the board, then a quiet link back to it. */
function IntroLink() {
  const [seen] = useState(isPracticeIntroSeen);
  if (seen) {
    return (
      <Link to="/practice/intro" className="link link-primary inline-flex w-fit items-center gap-1.5 text-sm">
        <Eye className="size-4" aria-hidden="true" /> What the shading on a board means
      </Link>
    );
  }
  return (
    <Link to="/practice/intro" className="card border border-primary/40 bg-primary/5 shadow-sm transition-colors hover:bg-primary/10">
      <span className="card-body flex-row items-center gap-3 p-4">
        <Eye className="size-6 shrink-0 text-primary" aria-hidden="true" />
        <span className="grid flex-1 gap-0.5">
          <span className="font-semibold">Start here: reading the board</span>
          <span className="text-sm text-base-content/70">What the notes and the yellow shading mean, and how to answer.</span>
        </span>
        <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
      </span>
    </Link>
  );
}

/** How many free drills are left, or a thank-you for a supporter. */
function Allowance({ practice }: { practice: Practice }) {
  if (practice.drillsLeft === null) {
    return (
      <p className="flex items-center gap-2 text-sm">
        <Unlimited className="size-4 shrink-0 text-secondary" aria-hidden="true" /> Unlimited drills. Thanks for supporting Pidoku!
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <Target className="size-4 shrink-0 text-primary" aria-hidden="true" />
      <span>
        {drillsLeftText(practice.drillsLeft, practice.freeDrills)}
        {practice.nextDrillAt && `: the next comes ${nextDrillText(practice.nextDrillAt)}`}.
      </span>
      <SupporterLink />
    </p>
  );
}

/** "Supporters get unlimited drills", linking to Support Pidoku when there's a Ko-fi page. */
function SupporterLink() {
  if (KOFI_URL === null) return null;
  return (
    <Link to="/me/support" className="link link-secondary inline-flex items-center gap-1">
      <Coffee className="size-3.5" aria-hidden="true" /> Supporters get unlimited drills
    </Link>
  );
}

function TechniqueCard({ lesson, progress, drillsKnown }: { lesson: Lesson; progress: PracticeTechnique | null; drillsKnown: boolean }) {
  const info = strategyInfo(lesson.strategy)!;
  // Drills open once the lesson is done (the server checks too).
  const drillsLocked = drillsKnown && !(progress?.lessonDone ?? false);
  const drillsOpen = !drillsKnown || (progress?.drillsAvailable ?? false);
  return (
    <article className="card border border-base-300 bg-base-100 shadow-sm">
      <div className="card-body gap-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex-1 font-semibold">{info.name}</h3>
          {progress?.lessonDone && (
            <span className="badge badge-soft badge-success gap-1">
              <LessonBadge strategy={lesson.strategy} tier={lesson.tier} earned className="size-4" /> Lesson done
            </span>
          )}
          {progress && progress.drillsTried > 0 && (
            <span className="badge badge-soft gap-1" title={`${progress.firstTry} first try`}>
              {progress.drillsSolved} / {progress.drillsTried} drills solved
            </span>
          )}
        </div>
        <p className="text-sm text-base-content/70">{lessonText(lesson.strategy)?.summary ?? info.lookFor}</p>
        <div className="flex flex-wrap gap-2">
          <Link to={`/practice/${lesson.strategy}`} className={`btn btn-sm ${progress?.lessonDone ? 'btn-plain' : 'btn-primary'}`}>
            <BookOpen className="size-4" aria-hidden="true" /> {progress?.lessonDone ? 'Lesson again' : 'Lesson'}
          </Link>
          {drillsLocked ? (
            <span className="btn btn-sm btn-disabled" aria-disabled="true" aria-label="Drill: finish the lesson first" title="Finish the lesson to unlock its drills">
              <Lock className="size-4" aria-hidden="true" /> Drill
            </span>
          ) : drillsOpen ? (
            <Link to={`/practice/${lesson.strategy}/drill`} className={`btn btn-sm ${progress?.lessonDone ? 'btn-primary' : 'btn-plain'}`}>
              <Target className="size-4" aria-hidden="true" /> Drill
            </Link>
          ) : (
            <span className="btn btn-sm btn-disabled" aria-disabled="true">
              <Target className="size-4" aria-hidden="true" /> No drills yet
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

/** `/practice/{strategy}`: the technique's lesson. Not recorded until the last board is done. */
export function LessonPage() {
  const { strategy = '' } = useParams();
  const lesson = lessonFor(strategy);
  if (!lesson) return <Navigate to="/practice" replace />;
  // Keyed so moving to another technique starts its lesson from the top.
  return <LessonSteps key={lesson.strategy} lesson={lesson} />;
}

function LessonSteps({ lesson }: { lesson: Lesson }) {
  const info = strategyInfo(lesson.strategy)!;
  // 0: what it is; 1: the worked example; 2 on: the boards to try; then the end.
  const [index, setIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const tries = lesson.practice;
  const tryIndex = index - 2;
  const done = index >= 2 + tries.length;
  useScrollToTop(index);

  // The lesson itself works offline; only the record of finishing it needs the server, and the
  // drills wait for that record. Starts out saving, so only a retry needs to say so.
  const [record, setRecord] = useState<{ status: 'saving' | 'saved' } | { status: 'failed'; message: string }>({ status: 'saving' });
  const save = useCallback(() => {
    completeLesson(lesson.strategy)
      .then(() => setRecord({ status: 'saved' }))
      .catch((e: unknown) => setRecord({ status: 'failed', message: errorMessage(e) }));
  }, [lesson.strategy]);
  useEffect(() => {
    if (done) save();
  }, [done, save]);

  return (
    <SubPage back={{ to: '/practice', label: 'Practice' }} icon={BookOpen} title={info.name}>
      {!done && (
        <p className="text-sm text-base-content/60 tabular-nums" aria-label={`Step ${index + 1} of ${2 + tries.length}`}>
          {index + 1} / {2 + tries.length}
        </p>
      )}
      {index === 0 && (
        <Card title="How it works">
          <LessonIntro text={lessonText(lesson.strategy)} fallback={info.explanation || info.lookFor} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setIndex(1)} autoFocus>
              See one <ArrowRight className="size-4" aria-hidden="true" />
            </button>
            <Link to="/practice/intro" className="link link-primary inline-flex items-center gap-1.5 text-sm">
              <Eye className="size-4" aria-hidden="true" /> What the shading means
            </Link>
          </div>
        </Card>
      )}
      {index === 1 && <Example board={lesson.example} onNext={() => setIndex(2)} />}
      {tryIndex >= 0 && tryIndex < tries.length && (
        <section className="grid gap-3" aria-labelledby="try-title">
          <h2 id="try-title" className="text-lg font-semibold">
            Your turn ({tryIndex + 1} of {tries.length})
          </h2>
          <DrillBoard
            key={tryIndex}
            def={tries[tryIndex]}
            strategy={lesson.strategy}
            area={tries[tryIndex].step.units}
            hint={async () => tries[tryIndex].step}
            // The first hint comes free: where to look. The other techniques already shade that area.
            initialHints={placesDigits(lesson.strategy) ? 1 : 0}
            grade={localGrade(tries[tryIndex])}
            reveal={async () => tries[tryIndex].step}
            onFinished={() => setFinished(true)}
          />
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
        <Card title={<><CircleCheck className="size-5 text-success" aria-hidden="true" /> Lesson done</>}>
          <div className="flex items-center gap-4">
            <LessonBadge strategy={lesson.strategy} tier={lesson.tier} earned className="size-24 animate-badge-pop motion-reduce:animate-none" />
            <p>
              You earned the <strong>{info.name}</strong> badge. Now find {techniqueNoun(info.name)}s in boards from real puzzles.
            </p>
          </div>
          {record.status === 'failed' && (
            <p role="alert" className="text-sm text-error">
              Couldn't save that you finished the lesson, so its drills are still locked. {record.message}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {record.status === 'saved' ? (
              <Link to={`/practice/${lesson.strategy}/drill`} className="btn btn-primary btn-sm">
                <Target className="size-4" aria-hidden="true" /> Drill
              </Link>
            ) : record.status === 'saving' ? (
              <span className="btn btn-primary btn-sm btn-disabled" aria-disabled="true">
                <span className="loading loading-spinner loading-xs" aria-hidden="true" /> Drill
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setRecord({ status: 'saving' });
                  save();
                }}
              >
                <RotateCw className="size-4" aria-hidden="true" /> Try again
              </button>
            )}
            <Link to="/practice" className="btn btn-plain btn-sm">
              All techniques
            </Link>
          </div>
        </Card>
      )}
    </SubPage>
  );
}

/** A lesson board's answers are checked here, against every move the engine listed for it. */
function localGrade(board: LessonBoard) {
  return async (answer: DrillAnswer) => {
    const verdict = gradeLocally(board.moves, board.solution, answer);
    return { verdict, move: verdict === 'CORRECT' ? board.step : undefined };
  };
}

/** The worked example: the board with the move marked, and why it works. */
function Example({ board, onNext }: { board: LessonBoard; onNext: () => void }) {
  const state = useMemo(() => drillGame(board, board.step.strategy), [board]);
  return (
    <section className="grid gap-3" aria-labelledby="example-title">
      <h2 id="example-title" className="text-lg font-semibold">
        An example
      </h2>
      <PiSays>Here’s one, marked on the board. {board.step.text}</PiSays>
      <div className="flex justify-center">
        <Board state={state} onSelect={() => {}} highlight={moveHighlight(board.size, board.step)} />
      </div>
      <button type="button" className="btn btn-primary btn-sm w-fit" onClick={onNext} autoFocus>
        Try for yourself <ArrowRight className="size-4" aria-hidden="true" />
      </button>
    </section>
  );
}

type DrillState =
  | { status: 'loading' }
  | { status: 'ready'; drill: ApiDrill; finished: boolean }
  | { status: 'limit'; nextDrillAt: string }
  | { status: 'none' }
  | { status: 'locked' }
  | { status: 'failed'; message: string };

/** `/practice/{strategy}/drill`: drills of the technique, one after another. */
export function DrillPage() {
  const { strategy = '' } = useParams();
  if (!lessonFor(strategy)) return <Navigate to="/practice" replace />;
  // Keyed so moving to another technique starts over: loading, and a late answer for the
  // previous technique's drill lands on the unmounted one.
  return <DrillSession key={strategy} strategy={strategy} />;
}

function DrillSession({ strategy }: { strategy: string }) {
  const [state, setState] = useState<DrillState>({ status: 'loading' });
  useScrollToTop(state.status === 'ready' ? state.drill.attemptId : null);

  // Starts out loading, so only Next and Retry need to say so.
  const fetchDrill = useCallback(() => {
    startDrill(strategy)
      .then((drill) => setState({ status: 'ready', drill, finished: false }))
      .catch((e: unknown) => {
        if (e instanceof DrillLimitError) setState({ status: 'limit', nextDrillAt: e.nextDrillAt });
        else if (e instanceof ApiError && e.status === 404) setState({ status: 'none' });
        else if (e instanceof ApiError && e.status === 403) setState({ status: 'locked' });
        else setState({ status: 'failed', message: errorMessage(e) });
      });
  }, [strategy]);

  const next = () => {
    setState({ status: 'loading' });
    fetchDrill();
  };

  useEffect(() => {
    fetchDrill();
  }, [fetchDrill]);

  const name = strategyName(strategy) ?? strategy;

  return (
    <SubPage back={{ to: '/practice', label: 'Practice' }} icon={Target} title={`${name} drill`}>
      {state.status === 'loading' && <Loading />}
      {state.status === 'failed' && <Failed message={state.message} onRetry={next} />}
      {state.status === 'none' && (
        <Card>
          <p>There are no {techniqueNoun(name)} drills yet. They come from new puzzles, so check back soon.</p>
          <Link to={`/practice/${strategy}`} className="btn btn-plain btn-sm w-fit">
            <BookOpen className="size-4" aria-hidden="true" /> The lesson
          </Link>
        </Card>
      )}
      {state.status === 'locked' && (
        <Card title={<><Lock className="size-5 text-primary" aria-hidden="true" /> Finish the lesson first</>}>
          <p>{name} drills open once you've done its lesson: what to look for, a worked example, and three boards to try.</p>
          <Link to={`/practice/${strategy}`} className="btn btn-primary btn-sm w-fit">
            <BookOpen className="size-4" aria-hidden="true" /> The lesson
          </Link>
        </Card>
      )}
      {state.status === 'limit' && <LimitCard nextDrillAt={state.nextDrillAt} strategy={strategy} />}
      {state.status === 'ready' && (
        <>
          {state.drill.repeat && (
            <p className="flex items-center gap-2 text-sm text-base-content/70">
              <Repeat className="size-4 shrink-0" aria-hidden="true" /> You've done every {techniqueNoun(name)} drill there is, so here's one you've seen.
            </p>
          )}
          <DrillBoard
            key={state.drill.attemptId}
            def={{ size: state.drill.size, board: state.drill.board, notes: state.drill.notes, solution: null }}
            strategy={strategy}
            area={state.drill.area}
            hint={async (level) => (await hintDrill(state.drill.attemptId, level)).explanation}
            initialHints={state.drill.hintsUsed}
            grade={async (answer) => {
              const result = await answerDrill(
                state.drill.attemptId,
                answer.kind === 'place' ? { cell: answer.cell, digit: answer.digit } : { eliminations: answer.eliminations },
              );
              return { verdict: result.verdict === 'REVEALED' ? 'WRONG' : result.verdict, move: result.explanation };
            }}
            reveal={async () => (await revealDrill(state.drill.attemptId)).explanation ?? null}
            onFinished={() => setState((s) => (s.status === 'ready' ? { ...s, finished: true } : s))}
          />
          {state.finished && <AfterDrill drillsLeft={state.drill.drillsLeft} onNext={next} />}
        </>
      )}
    </SubPage>
  );
}

/** After a drill: the next one, or (with no free ones left) when the next comes. */
function AfterDrill({ drillsLeft, onNext }: { drillsLeft: number | null; onNext: () => void }) {
  if (drillsLeft === 0) {
    return (
      <Card>
        <p>That was your last free drill for now. Lessons are always free.</p>
        <SupporterLink />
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
        <SupporterLink />
      </div>
    </Card>
  );
}
