import { ArrowRight, BookOpen, CircleCheck, Coffee, Dumbbell, Eye, Infinity as Unlimited, Lock, Target, Workflow } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useLoad } from '../api/useLoad';
import { strategyInfo, strategyName } from '../game/strategies';
import { KOFI_URL } from '../player/support';
import { Failed, Loading } from '../ui/LoadStatus';
import { SubPage } from '../ui/SubPage';
import { fetchPractice, type Practice, type PracticeCombo, type PracticeTechnique } from './api';
import { LessonBadge } from './LessonBadge';
import { LESSONS, TIERS, type Lesson } from './lessons';
import { comboText, comboTitle, lessonText } from './lessonText';
import { drillsLeftText, nextDrillText } from './practice';
import { isPracticeIntroSeen } from './storage';
import { UnlimitedDrillsLink } from './UnlimitedDrillsLink';

/**
 * `/practice`: every technique with a lesson, by tier, with the player's progress. A lesson is free
 * (bundled, works offline): what to look for, a worked example, and three boards to try. Then come
 * drills from the API: boards from real puzzles where the next move needs the technique, a few a
 * day, unlimited for supporters.
 */
export function PracticePage() {
  const { state, reload } = useLoad('practice', fetchPractice);
  const progress = useMemo(() => {
    const byStrategy = new Map<string, PracticeTechnique>();
    if (state.status === 'loaded') for (const t of state.value.techniques) byStrategy.set(t.strategy, t);
    return byStrategy;
  }, [state]);

  return (
    <SubPage back={{ to: '/', label: 'Puzzles' }} icon={Dumbbell} title="Practice">
      <p className="text-base-content/70">
        Learn strategies to solve Pidoku puzzles. They aren't only for solving: they're also used to rate how difficult a puzzle is, so knowing them tells you what you're up against.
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
      <UnlimitedDrillsLink />
    </p>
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
