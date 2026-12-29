import { BarChart3, CalendarDays, Clock, Flame, FlaskConical, Hourglass, Pi, Sparkles, Target, Trophy } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useLoad } from '../api/useLoad';
import { formatTime } from '../game/format';
import { KOFI_URL } from '../player/support';
import { Card } from '../ui/Card';
import { LoadStatus } from '../ui/LoadStatus';
import { SubPage } from '../ui/SubPage';
import { Tile } from '../ui/Tile';
import { fetchSolves, type PlayerSolves, type StatsSolve } from './api';
import { Bars } from './charts/Bars';
import { Calendar } from './charts/Calendar';
import { Dial } from './charts/Dial';
import { calendar, curiosities, formatDuration, odometer, playTime, whenPlayed } from './solveStats';
import { YourTimes } from './YourTimes';

/** How far back the calendar goes: half a year fits a phone. */
const CALENDAR_WEEKS = 26;

const puzzles = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'puzzle' : 'puzzles'}`;

/**
 * `/me/stats`: the player's play time and how they do. The first half goes by every puzzle they've
 * finished; under "Your times" each puzzle counts once, by its first solve, with three switches, all
 * remembered: which puzzles, total times (with penalties) or raw ones, and whether solves with hints
 * or auto notes count (off by default, so averages compare like with like). The sums are done here, in the browser (stats/solveStats.ts).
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
      <YourTimes data={data} now={now} />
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
