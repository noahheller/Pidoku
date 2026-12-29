import { Workflow } from 'lucide-react';
import { Link } from 'react-router';
import { formatDay } from '../game/format';
import { strategyName } from '../game/strategies';
import { LessonBadge } from '../practice/LessonBadge';
import { comboTitle } from '../practice/lessonText';
import { LESSON_TECHNIQUES } from '../practice/practice';
import type { PlayerProfile } from './api';

/**
 * A badge for each practice lesson finished, out of all of them (see LessonBadge).
 * On your own profile the ones still to earn link to their lesson; on someone else's the card only
 * shows once they've earned one.
 */
export function LessonBadges({ profile }: { profile: PlayerProfile }) {
  const done = new Map(profile.lessons.map((l) => [l.strategy, l.completedAt]));
  const earned = LESSON_TECHNIQUES.filter((t) => done.has(t.strategy)).length;
  if (earned === 0 && profile.combos.length === 0 && !profile.you) return null;
  return (
    <section className="card border border-base-300 bg-base-100 shadow-sm" aria-labelledby="lessons-title">
      <div className="card-body gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="lessons-title" className="font-semibold">
            Lessons
          </h2>
          <span className="text-sm text-base-content/60 tabular-nums">
            {earned} of {LESSON_TECHNIQUES.length}
          </span>
        </div>
        {earned === 0 && (
          <p className="text-sm text-base-content/60">
            Finish a lesson in{' '}
            <Link to="/practice" className="link link-primary">
              Practice
            </Link>{' '}
            to earn its badge.
          </p>
        )}
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-label="Lesson badges">
          {LESSON_TECHNIQUES.map(({ strategy, tier }) => {
            const name = strategyName(strategy) ?? strategy;
            const at = done.get(strategy);
            const badge = (
              <>
                <LessonBadge strategy={strategy} tier={tier} earned={at !== undefined} className="size-14" />
                <span className={`text-center text-xs leading-tight ${at ? 'font-medium' : 'text-base-content/50'}`}>{name}</span>
              </>
            );
            const label = at ? `${name}: lesson finished ${formatDay(at)}` : `${name}: not yet`;
            return (
              <li key={strategy} aria-label={label} title={label}>
                {!at && profile.you ? (
                  <Link to={`/practice/${strategy}`} className="grid justify-items-center gap-1 rounded-box p-1.5 hover:bg-base-200">
                    {badge}
                  </Link>
                ) : (
                  <span className="grid justify-items-center gap-1 p-1.5">{badge}</span>
                )}
              </li>
            );
          })}
        </ul>
        {profile.combos.length > 0 && (
          <>
            <h3 className="text-sm font-semibold">Combos</h3>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-label="Combo badges">
              {profile.combos.map(({ strategy, completedAt }) => {
                const name = strategyName(strategy) ?? strategy;
                const label = `${comboTitle(name)}: combo finished ${formatDay(completedAt)}`;
                return (
                  <li key={strategy} aria-label={label} title={label} className="grid justify-items-center gap-1 p-1.5">
                    <span className="grid size-10 place-items-center rounded-full bg-secondary/15 text-secondary">
                      <Workflow className="size-5" aria-hidden="true" />
                    </span>
                    <span className="text-center text-xs leading-tight font-medium">{comboTitle(name)}</span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
