import { Hourglass, Lightbulb, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Difficulty } from '../game/difficulty';
import { formatPenalty, formatTime } from '../game/format';
import { Card } from '../ui/Card';
import { Switch } from '../ui/Switch';
import type { PlayerSolves, StatsSolve } from './api';
import { countedFrom, formatDuration, isAssisted, mostPlayed, summarize, timeSplit, type DifficultyStats, type StatsSource, type TimeKind } from './solveStats';
import { cleanPercent, formatMistakes, trendLine } from './stats';
import { loadStatsIncludeAssisted, loadStatsSource, loadStatsTime, loadTuning, saveStatsIncludeAssisted, saveStatsSource, saveStatsTime, saveTuning } from './storage';
import { TimesCard } from './TimesCard';
import { DEFAULT_TUNING, type Tuning } from './tuning';

const SOURCES: [StatsSource, string][] = [
  ['all', 'All'],
  ['daily', 'Dailies'],
  ['random', 'Random'],
];

const TIMES: [TimeKind, string][] = [
  ['total', 'Total'],
  ['raw', 'Raw'],
];

/**
 * "Your times", the part of the stats page with the switches: which puzzles, total times or raw, and
 * whether assisted solves count. Under them, one difficulty's times, where the time went, and how each
 * difficulty goes.
 */
export function YourTimes({ data, now }: { data: PlayerSolves; now: Date }) {
  const [source, setSource] = useState<StatsSource>(loadStatsSource);
  const [includeAssisted, setIncludeAssisted] = useState(loadStatsIncludeAssisted);
  const [kind, setKind] = useState<TimeKind>(loadStatsTime);
  const [asked, setAsked] = useState<Difficulty | null>(null);
  const [saved, setSaved] = useState(loadTuning);
  const tuning = data.supporter ? saved : DEFAULT_TUNING;
  const tune = (next: Tuning) => {
    setSaved(next);
    saveTuning(next);
  };

  const summaries = summarize(data.solves, source, includeAssisted, now, kind);
  const counted = countedFrom(data.solves, source).filter((s) => includeAssisted || !isAssisted(s));
  const played = summaries.filter((d) => d.solved > 0).map((d) => d.difficulty);
  const difficulty = asked !== null && played.includes(asked) ? asked : mostPlayed(counted);
  const which = { all: 'a puzzle', daily: 'a daily', random: 'a random puzzle' }[source];

  return (
    <>
      <section className="grid gap-3" aria-labelledby="times-title">
        <h2 id="times-title" className="text-xl font-bold">
          Your times
        </h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Switch
            label="Which puzzles"
            options={SOURCES}
            value={source}
            onChange={(s) => {
              setSource(s);
              saveStatsSource(s);
            }}
          />
          <Switch
            label="Which time"
            options={TIMES}
            value={kind}
            onChange={(k) => {
              setKind(k);
              saveStatsTime(k);
            }}
          />
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="toggle toggle-sm toggle-primary"
              checked={includeAssisted}
              onChange={(e) => {
                setIncludeAssisted(e.target.checked);
                saveStatsIncludeAssisted(e.target.checked);
              }}
            />
            Include assisted solves
          </label>
        </div>
        <p className="text-xs text-base-content/60">
          Each puzzle&apos;s first solve counts.{' '}
          {kind === 'total' ? "Total times include the leaderboards' penalties for mistakes and hints." : "Raw times are the game's clock alone, without the penalties for mistakes and hints."}{' '}
          {includeAssisted ? 'Solves with hints or auto notes are counted.' : 'Solves with hints or auto notes are left out.'}
        </p>
      </section>

      {summaries.length === 0 ? (
        <p className="text-base-content/60">
          You haven&apos;t solved {which} yet.{' '}
          <Link to="/" className="link link-primary">
            Play one
          </Link>
        </p>
      ) : (
        <>
          {difficulty && (
            <TimesCard
              solves={counted.filter((s) => s.difficulty === difficulty)}
              difficulty={difficulty}
              difficulties={played}
              onDifficulty={setAsked}
              kind={kind}
              now={now}
              tuning={tuning}
              onTune={data.supporter ? tune : null}
            />
          )}
          {counted.length > 0 && <SplitCard solves={counted} />}
          <ul className="grid gap-3" aria-label="By difficulty">
            {summaries.map((d) => (
              <DifficultyCard key={d.difficulty} stats={d} includeAssisted={includeAssisted} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function SplitCard({ solves }: { solves: readonly StatsSolve[] }) {
  const { solvingMs, mistakesMs, hintsMs } = timeSplit(solves);
  const total = solvingMs + mistakesMs + hintsMs;
  const parts = [
    { name: 'Solving', ms: solvingMs, color: 'var(--color-primary)', text: formatDuration(solvingMs) },
    { name: 'Mistakes', ms: mistakesMs, color: 'var(--color-error)', text: formatPenalty(mistakesMs) || 'none' },
    { name: 'Hints', ms: hintsMs, color: 'var(--color-secondary)', text: formatPenalty(hintsMs) || 'none' },
  ];
  const share = (ms: number) => (ms === 0 ? '0%' : ms / total < 0.01 ? 'under 1%' : `${Math.round((ms / total) * 100)}%`);
  return (
    <Card title={<><Hourglass className="size-5 text-primary" aria-hidden="true" /> Where the time went</>}>
      <div className="flex h-2 gap-0.5" aria-hidden="true">
        {parts.filter((p) => p.ms > 0).map((p) => (
          <span key={p.name} className="min-w-1 rounded-full" style={{ flexGrow: p.ms / total, flexBasis: 0, background: p.color }} />
        ))}
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        {parts.map((p) => (
          <div key={p.name}>
            <dt className="flex items-center gap-1.5 text-base-content/70">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden="true" /> {p.name}
            </dt>
            <dd>
              <span className="font-semibold">{p.text}</span> <span className="text-base-content/60">{share(p.ms)}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-base-content/60">Mistakes and hints are the time they added on the leaderboards.</p>
    </Card>
  );
}

function DifficultyCard({ stats, includeAssisted }: { stats: DifficultyStats; includeAssisted: boolean }) {
  const clean = cleanPercent(stats);
  const trend = trendLine(stats);
  const faster = stats.recentAverageMs !== null && stats.averageMs !== null && stats.recentAverageMs < stats.averageMs;
  const time = (ms: number | null) => (ms === null ? '–' : formatTime(ms));
  return (
    <li className="card border border-base-300 bg-base-100 shadow-sm" aria-labelledby={`stats-${stats.difficulty}`}>
      <div className="card-body gap-3 p-4 sm:p-5">
        <h2 id={`stats-${stats.difficulty}`} className="flex items-baseline justify-between gap-2">
          <span className="text-lg font-semibold capitalize">{stats.difficulty}</span>
          <span className="text-sm text-base-content/60">
            {stats.solved} {stats.solved === 1 ? 'solve' : 'solves'}
          </span>
        </h2>
        {stats.solved > 0 && (
          <dl className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            <Stat label="Average" value={time(stats.averageMs)} />
            <Stat label="Median" value={time(stats.medianMs)} />
            <Stat label="Best" value={time(stats.bestMs)} />
            <Stat label="Clean" value={clean === null ? '–' : `${clean}%`} icon={<Target className="size-3.5 text-success" aria-hidden="true" />} />
            <Stat label="Mistakes" value={formatMistakes(stats.averageMistakes)} note="avg" />
          </dl>
        )}
        {trend && (
          <p className="flex items-center gap-1.5 text-sm text-base-content/70">
            {faster ? <TrendingDown className="size-4 text-success" aria-hidden="true" /> : <TrendingUp className="size-4 text-base-content/50" aria-hidden="true" />}
            {trend}
          </p>
        )}
        {!includeAssisted && stats.assisted > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-base-content/60">
            <Lightbulb className="size-3.5" aria-hidden="true" />
            {stats.assisted} {stats.assisted === 1 ? 'solve' : 'solves'} with hints or auto notes not counted.
          </p>
        )}
      </div>
    </li>
  );
}

function Stat({ label, value, note, icon }: { label: string; value: string; note?: string; icon?: ReactNode }) {
  return (
    <div className="grid rounded-box bg-base-200 px-3 py-2">
      <dt className="flex items-center gap-1 text-xs font-semibold tracking-wide text-base-content/60 uppercase">
        {icon} {label}
      </dt>
      <dd className="text-lg font-bold tabular-nums">
        {value} {note && <span className="text-xs font-normal text-base-content/60">{note}</span>}
      </dd>
    </div>
  );
}
