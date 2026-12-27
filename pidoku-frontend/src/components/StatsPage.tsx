import { BarChart3, CalendarDays, ChartScatter, Clock, FlaskConical, Flame, Hourglass, Lightbulb, Pi, Sparkles, Target, TrendingDown, TrendingUp, Trophy } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { fetchSolves, type DifficultyStats, type PlayerSolves, type StatsSolve, type StatsSource } from '../api/client';
import { useLoad } from '../api/useLoad';
import type { Difficulty } from '../game/difficulty';
import { capitalize, formatPenalty, formatTime } from '../game/format';
import {
  calendar,
  countedFrom,
  curiosities,
  formatDuration,
  histogram,
  isAssisted,
  mostPlayed,
  odometer,
  playTime,
  summarize,
  timeOf,
  timeSplit,
  whenPlayed,
  type TimeKind,
} from '../game/solveStats';
import { cleanPercent, formatMistakes, trendLine } from '../game/stats';
import {
  loadStatsFrame,
  loadStatsIncludeAssisted,
  loadStatsSource,
  loadStatsTime,
  loadTuning,
  saveStatsFrame,
  saveStatsIncludeAssisted,
  saveStatsSource,
  saveStatsTime,
  saveTuning,
} from '../game/storage';
import { inFrame, shownBy, type TimeFrame, type Zoom } from '../game/timeFrame';
import { average, DEFAULT_TUNING, tuned, type AverageKind, type Tuning } from '../game/tuning';
import { KOFI_URL } from '../support';
import { Card } from '../ui/Card';
import { LoadStatus } from '../ui/LoadStatus';
import { SubPage } from '../ui/SubPage';
import { Switch } from '../ui/Switch';
import { Tile } from '../ui/Tile';
import { Bars } from './charts/Bars';
import { Calendar } from './charts/Calendar';
import { Dial } from './charts/Dial';
import { TimesChart, type TimePoint } from './charts/TimesChart';
import { TunePanel } from './TunePanel';

const SOURCES: [StatsSource, string][] = [
  ['all', 'All'],
  ['daily', 'Dailies'],
  ['random', 'Random'],
];

const TIMES: [TimeKind, string][] = [
  ['total', 'Total'],
  ['raw', 'Raw'],
];

const FRAMES: [TimeFrame, string][] = [
  ['30', '30 days'],
  ['90', '90 days'],
  ['365', '1 year'],
  ['all', 'All time'],
];

/** How far back the calendar goes: half a year fits a phone. */
const CALENDAR_WEEKS = 26;

const puzzles = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'puzzle' : 'puzzles'}`;

/**
 * `/me/stats`: the player's play time and how they do. The first half goes by every puzzle they've
 * finished; under "Your times" each puzzle counts once, by its first solve, with three switches, all
 * remembered: which puzzles, total times (with penalties) or raw ones, and whether solves with hints
 * or auto notes count (off by default, so averages compare like with like). The sums are done here, in the browser (game/solveStats.ts).
 * Supporters can also tune the times chart, and get the Lab (/me/stats/lab).
 */
export function StatsPage() {
  const { state, reload } = useLoad('solves', fetchSolves);
  return (
    <SubPage back={{ to: '/me', label: 'You' }} icon={BarChart3} title="Your stats">
      <LoadStatus state={state} onRetry={reload} />
      {state.status === 'loaded' && <Stats data={state.value} />}
    </SubPage>
  );
}

function Stats({ data }: { data: PlayerSolves }) {
  // Read once, so the page doesn't disagree with itself if midnight passes.
  const [now] = useState(() => new Date());
  const { solves } = data;
  const time = playTime(solves, data.unfinishedMs);
  return (
    <>
      <dl className="grid grid-cols-2 gap-3">
        <Tile icon={<Hourglass className="size-4 text-primary" aria-hidden="true" />} label="Played" value={formatDuration(time.totalMs)} />
        <Tile icon={<Target className="size-4 text-success" aria-hidden="true" />} label="Finished" value={solves.length.toLocaleString()} note={solves.length === 1 ? 'puzzle' : 'puzzles'} />
        <Tile icon={<Flame className="size-4 text-warning" aria-hidden="true" />} label="Streak" value={`${data.currentStreak}`} note={data.currentStreak === 1 ? 'day' : 'days'} />
        <Tile icon={<Trophy className="size-4 text-warning" aria-hidden="true" />} label="Best streak" value={`${data.bestStreak}`} note={data.bestStreak === 1 ? 'day' : 'days'} />
      </dl>
      {data.truncated && <p className="text-sm text-base-content/70">You&apos;ve finished so many that these are only your latest {solves.length.toLocaleString()}.</p>}
      {solves.length > 0 && (
        <>
          <PlayTimeCard solves={solves} unfinishedMs={data.unfinishedMs} now={now} />
          <WhenCard solves={solves} />
          <PiCard solves={solves} now={now} />
        </>
      )}
      <Times data={data} now={now} />
      {solves.length > 0 && <CuriositiesCard solves={solves} />}
      <LabLink supporter={data.supporter} />
    </>
  );
}

function PlayTimeCard({ solves, unfinishedMs, now }: { solves: readonly StatsSolve[]; unfinishedMs: number; now: Date }) {
  const time = playTime(solves, unfinishedMs);
  const weeks = calendar(solves, now, CALENDAR_WEEKS);
  const days = weeks.flat().filter((d) => d.solves > 0).length;
  const most = Math.max(...time.byDifficulty.map((d) => d.ms));
  return (
    <Card title={<><CalendarDays className="size-5 text-primary" aria-hidden="true" /> Play time</>}>
      <Calendar weeks={weeks} summary={`You finished a puzzle on ${days} ${days === 1 ? 'day' : 'days'} of the last ${CALENDAR_WEEKS} weeks.`} />
      <ul className="grid gap-2" aria-label="Time at each difficulty">
        {time.byDifficulty.map((d) => (
          <li key={d.difficulty} className="grid grid-cols-[4.5rem_1fr] items-center gap-x-3 text-sm">
            <span className="capitalize">{d.difficulty}</span>
            <span className="grid gap-1">
              <span className="text-base-content/70">
                {formatDuration(d.ms)} · {puzzles(d.solves)}
              </span>
              <span className="h-2 rounded-r-sm bg-primary" style={{ width: `${Math.max(1, (d.ms / most) * 100)}%` }} aria-hidden="true" />
            </span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-base-content/70">
        {time.typicalMs !== null && <>A puzzle usually takes you {formatTime(time.typicalMs)}.</>}{' '}
        {time.longest && (
          <>
            Your longest was <PuzzleLink solve={time.longest}>{formatTime(time.longest.gameMs)}</PuzzleLink>.
          </>
        )}{' '}
        {unfinishedMs >= 60_000 && <>{formatDuration(unfinishedMs)} of the total is on puzzles you haven&apos;t finished.</>}
      </p>
    </Card>
  );
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function WhenCard({ solves }: { solves: readonly StatsSolve[] }) {
  const { hours, weekdays } = whenPlayed(solves);
  const busiest = WEEKDAYS[weekdays.indexOf(Math.max(...weekdays))];
  return (
    <Card title={<><Clock className="size-5 text-primary" aria-hidden="true" /> When you play</>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Dial hours={hours} />
        <div className="self-end">
          <Bars
            label="Puzzles finished by weekday"
            summary={`${busiest} is your busiest day.`}
            bars={weekdays.map((value, i) => ({ tick: WEEKDAYS[i].slice(0, 2), name: WEEKDAYS[i], value, text: puzzles(value) }))}
          />
        </div>
      </div>
      <p className="text-xs text-base-content/60">By when you finished each puzzle, in this device&apos;s time zone.</p>
    </Card>
  );
}

function PiCard({ solves, now }: { solves: readonly StatsSolve[]; now: Date }) {
  const { digits, places, milestone, due } = odometer(solves, now);
  return (
    <Card title={<><Pi className="size-5 text-primary" aria-hidden="true" /> Your π odometer</>}>
      <p>
        You&apos;ve written <strong>{digits.toLocaleString()}</strong> digits. Lined up, that&apos;s π to <strong>{places.toLocaleString()}</strong> decimal places.
      </p>
      <progress className="progress progress-primary w-full" value={digits} max={milestone} aria-label={`${digits.toLocaleString()} of ${milestone.toLocaleString()} digits`} />
      <p className="text-sm text-base-content/70">
        Next stop: {milestone.toLocaleString()}
        {due && <>, around {due.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })} at your pace over the last month</>}.
      </p>
    </Card>
  );
}

function CuriositiesCard({ solves }: { solves: readonly StatsSolve[] }) {
  const found = curiosities(solves);
  if (!found) return null;
  const { closestToPi, primes, palindromes } = found;
  return (
    <Card title={<><Sparkles className="size-5 text-primary" aria-hidden="true" /> Curiosities</>}>
      <ul className="grid gap-2 text-sm">
        <li>
          Your solve closest to 3:14 took <PuzzleLink solve={closestToPi}>{formatTime(closestToPi.gameMs)}</PuzzleLink>.
        </li>
        {primes && (
          <li>
            {primes.count === 1 ? '1 solve' : `${primes.count.toLocaleString()} solves`} took a prime number of seconds. The largest prime is{' '}
            <PuzzleLink solve={primes.largest}>{Math.floor(primes.largest.gameMs / 1000).toLocaleString()}</PuzzleLink>.
          </li>
        )}
        {palindromes && (
          <li>
            {palindromes.count === 1 ? '1 time reads' : `${palindromes.count.toLocaleString()} times read`} the same backward, {palindromes.count === 1 ? '' : 'the latest '}
            <PuzzleLink solve={palindromes.latest}>{formatTime(palindromes.latest.gameMs)}</PuzzleLink>.
          </li>
        )}
      </ul>
    </Card>
  );
}

function PuzzleLink({ solve, children }: { solve: StatsSolve; children: ReactNode }) {
  return (
    <Link to={`/p/${solve.shareCode}`} className="link link-primary">
      {children}
    </Link>
  );
}

const AVERAGE_WORDS: Record<AverageKind, string> = { mean: 'mean', median: 'median', geometric: 'geometric mean', harmonic: 'harmonic mean' };

/** The part with the switches: times, where the time went, and each difficulty. */
function Times({ data, now }: { data: PlayerSolves; now: Date }) {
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

function TimesCard({
  solves,
  difficulty,
  difficulties,
  onDifficulty,
  kind,
  now,
  tuning,
  onTune,
}: {
  solves: readonly StatsSolve[];
  difficulty: Difficulty;
  difficulties: readonly Difficulty[];
  onDifficulty: (difficulty: Difficulty) => void;
  kind: TimeKind;
  now: Date;
  tuning: Tuning;
  /** Null for a player without the controls. */
  onTune: ((tuning: Tuning) => void) | null;
}) {
  const [frame, setFrame] = useState<TimeFrame>(loadStatsFrame);
  const [zoom, setZoom] = useState<Zoom | null>(null);
  const eligible = solves.filter((s) => !(tuning.noRaces && s.race));
  const times = eligible.map((s) => timeOf(s, kind));
  // Over every solve, so that outliers and the running average don't change with what's shown.
  const { points: at } = tuned(times, tuning);
  const points: TimePoint[] = eligible.map((solve, i) => ({ solve, ms: times[i], ...at[i] })).filter((p) => inFrame(Date.parse(p.solve.completedAt), frame, now));
  const [first, last] = shownBy(zoom, points.map((p) => Date.parse(p.solve.completedAt)));
  const shown = points.slice(first, last + 1);
  const kept = shown.filter((p) => !p.outlier).map((p) => p.ms);
  const usual = average(kept, tuning.average);
  const word = AVERAGE_WORDS[tuning.average];
  const leftOut = shown.length - kept.length;
  const bins = histogram(kept, tuning.log);
  const position = (t: number) => {
    const scale = tuning.log ? Math.log : (x: number) => x;
    const [from, to] = [scale(Math.max(1, bins[0].from)), scale(bins[bins.length - 1].to)];
    return (scale(t) - from) / (to - from);
  };
  const back = `in the last ${frame === '365' ? 'year' : `${frame} days`}`;
  const during = shown.length < points.length ? ' in this stretch' : frame === 'all' ? '' : ` ${back}`;
  const summary =
    usual === null
      ? `Every solve${during} is left out as an outlier.`
      : `Your ${word} is ${formatTime(usual)} over ${kept.length} ${kept.length === 1 ? 'solve' : 'solves'}${during}${leftOut > 0 ? `, with ${leftOut} left out` : ''}.`;
  // A tick under every bar would run together on a phone.
  const every = Math.ceil(bins.length / 5);
  return (
    <Card title={<><ChartScatter className="size-5 text-primary" aria-hidden="true" /> Solve by solve</>}>
      <label className="flex items-center gap-2 text-sm">
        Difficulty
        <select className="select select-sm w-auto capitalize" value={difficulty} onChange={(e) => {
            onDifficulty(e.target.value as Difficulty);
            setZoom(null);
          }}
        >
          {difficulties.map((d) => (
            <option key={d} value={d}>
              {capitalize(d)}
            </option>
          ))}
        </select>
      </label>
      <Switch
        label="Time frame"
        options={FRAMES}
        value={frame}
        onChange={(f) => {
          setFrame(f);
          setZoom(null);
          saveStatsFrame(f);
        }}
      />
      {onTune && <TunePanel tuning={tuning} onChange={onTune} />}
      {eligible.length === 0 ? (
        <p className="text-sm text-base-content/70">Every solve here was a party race, which you&apos;ve left out.</p>
      ) : points.length === 0 ? (
        <p className="text-sm text-base-content/70">
          No {difficulty} solves {back}.
        </p>
      ) : (
        <>
          <TimesChart
            key={`${difficulty} ${frame}`}
            points={points}
            zoom={zoom}
            onZoom={setZoom}
            whole={points.length === eligible.length}
            log={tuning.log}
            averageName={word}
            summary={summary}
          />
          {usual !== null && (
            <>
              <h3 className="font-semibold">How they spread</h3>
              <Bars
                label={`${capitalize(difficulty)} solves by time`}
                summary={`Each bar is how many solves took about that long.${tuning.log ? ' The bars are evenly wide on a logarithmic axis.' : ''}`}
                marker={{ at: position(usual), text: `${word} ${formatTime(usual)}` }}
                bars={bins.map((b, i) => ({
                  tick: i % every === 0 ? formatTime(b.from) : '',
                  name: `${formatTime(b.from)}–${formatTime(b.to)}`,
                  value: b.count,
                  text: b.count === 1 ? '1 solve' : `${b.count} solves`,
                }))}
              />
            </>
          )}
        </>
      )}
    </Card>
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

function LabLink({ supporter }: { supporter: boolean }) {
  if (!supporter && KOFI_URL === null) return null;
  return (
    <Card title={<><FlaskConical className="size-5 text-secondary" aria-hidden="true" /> The Lab</>}>
      <p className="text-sm">
        Your learning curve, the odds of beating a time, and π worked out from your own solves.
        {!supporter && ' The Lab and the controls for the times chart are a thank-you for supporters on Ko-fi.'}
      </p>
      <Link to={supporter ? '/me/stats/lab' : '/me/support'} className="btn btn-secondary btn-sm w-fit">
        {supporter ? 'Open the Lab' : 'Support Pidoku'}
      </Link>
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
