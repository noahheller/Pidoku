import { Dices, Pause, Pi, Play, Route, TrendingDown } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { StatsSolve } from '../../api/client';
import { DIFFICULTIES, type Difficulty } from '../../game/difficulty';
import { capitalize, formatTime } from '../../game/format';
import { chanceUnder, fitLearning, formatChance, learningSolves, MIN_FOR_LEARNING, MIN_FOR_ODDS, MIN_FOR_PI, outlook, perDoubling, piFromTimes, timeAtChance, type Learning } from '../../game/lab';
import { MAX_WALK, piDigits, piWalk } from '../../game/piDigits';
import { digitsWritten } from '../../game/solveStats';
import { Card } from '../../ui/Card';
import { Legend, Numbers, Readout } from '../charts/parts';
import { Plot } from '../charts/Plot';
import { linePath, usePick } from '../charts/useChart';

const CURVE = 'var(--color-base-content)';
const percent = (share: number) => `${Math.round(Math.abs(share) * 100)}%`;

export function NotYet({ children }: { children: ReactNode }) {
  return <p className="text-sm text-base-content/70">{children}</p>;
}

/** Up to `count` whole numbers from 1 to `to`, evenly spread. */
function upTo(to: number, count = 4): number[] {
  return [...new Set(Array.from({ length: count }, (_, i) => Math.round(1 + ((to - 1) * i) / (count - 1))))];
}

/** The learning curve and the odds machine: one fit, two questions. */
export function PracticeCards({ solves }: { solves: readonly StatsSolve[] }) {
  const own = learningSolves(solves);
  const fit = fitLearning(own);
  return (
    <>
      <LearningCard fit={fit} own={own.length} />
      <OddsCard fit={fit} own={own} />
    </>
  );
}

function LearningCard({ fit, own }: { fit: Learning | null; own: number }) {
  const picker = usePick(fit?.points.length ?? 0);
  const title = <><TrendingDown className="size-5 text-primary" aria-hidden="true" /> Your learning curve</>;
  if (!fit) {
    return (
      <Card title={title}>
        <NotYet>
          This needs at least {MIN_FOR_LEARNING} puzzles solved without hints or auto notes, a few of them at the same difficulty. You have {own}.
        </NotYet>
      </Card>
    );
  }
  const gain = perDoubling(fit.slope);
  const [best, worst] = [perDoubling(fit.low), perDoubling(fit.high)];
  const range = `${percent(worst)} to ${percent(best)}`;
  const verdict =
    fit.verdict === 'faster' ? (
      <>
        Each time your number of solves doubles, you get about <strong>{percent(gain)} faster</strong> (likely {range}).
      </>
    ) : fit.verdict === 'slower' ? (
      <>
        Your times have crept up as you&apos;ve played: about <strong>{percent(gain)}</strong> with each doubling (likely {percent(best)} to {percent(worst)}).
      </>
    ) : (
      <>
        Can&apos;t tell yet: your times jump about more than they&apos;ve shifted. Each doubling of your solves could mean anything from {percent(best)} faster to {percent(worst)} slower.
      </>
    );
  const top = Math.min(3, Math.max(1.2, ...fit.points.map((p) => p.share)));
  const step = top > 2 ? 1 : 0.5;
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  const curve = Array.from({ length: 60 }, (_, i) => 1 + ((fit.n - 1) * i) / 59).map((k) => ({ x: k, y: k ** fit.slope }));
  const at = picker.at === null ? null : fit.points[picker.at];
  return (
    <Card title={title}>
      <p className="text-sm">{verdict}</p>
      <Plot
        label={`Each solve's time against where you started, and the curve through them. ${fit.n} solves.`}
        x={{ from: 1, to: fit.n, ticks: upTo(fit.n), text: String, name: 'Solve number' }}
        y={{ from: 0, to: top, ticks, text: (v) => `${Math.round(v * 100)}%` }}
        dots={fit.points.map((p) => ({ x: p.k, y: p.share }))}
        lines={[{ points: curve, color: CURVE }]}
        pick={{ along: fit.points.map((p) => p.k), ...picker }}
      />
      <Readout>
        {at ? (
          <>
            Solve {at.k}, {at.solve.difficulty}: {formatTime(at.solve.gameMs)}, {Math.round(at.share * 100)}% of where the curve starts for {at.solve.difficulty}.
          </>
        ) : (
          'Each time as a share of where you started at that difficulty, so easy and fiendish fit on one chart.'
        )}
      </Readout>
      <Legend items={[{ label: 'A solve', color: 'var(--color-primary)' }, { label: 'The curve', color: CURVE }]} />
      <details className="text-xs text-base-content/70">
        <summary className="w-fit cursor-pointer">The math</summary>
        <p className="mt-1">
          The power law of practice: time = start × solves<sup>b</sup>. On logarithms that&apos;s a straight line, fitted by least squares with a level of its own for each difficulty and one slope for them all.
          Yours is b = {fit.slope.toFixed(3)}, from {fit.low.toFixed(3)} to {fit.high.toFixed(3)} with 95% confidence. It goes by the first time you solved each puzzle, without hints, auto notes or a race, and before penalties.
        </p>
      </details>
      <Numbers label="Your solves on the curve" head={['Solve', 'Difficulty', 'Time', 'Of the start']} rows={fit.points.map((p) => [p.k, p.solve.difficulty, formatTime(p.solve.gameMs), `${Math.round(p.share * 100)}%`])} />
    </Card>
  );
}

/** Targets move in steps of 5 seconds. */
const TARGET_STEP = 5_000;

function OddsCard({ fit, own }: { fit: Learning | null; own: readonly StatsSolve[] }) {
  const [asked, setAsked] = useState<Difficulty | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const known = fit ? DIFFICULTIES.filter((d) => outlook(fit, d) !== null) : [];
  const title = <><Dices className="size-5 text-primary" aria-hidden="true" /> The odds machine</>;
  if (!fit || known.length === 0) {
    return (
      <Card title={title}>
        <NotYet>
          Your chance of beating a time you pick. It goes by your learning curve, so it needs the same solves, and {MIN_FOR_ODDS} at a difficulty.
        </NotYet>
      </Card>
    );
  }
  const most = known.reduce((a, d) => (fit.groups.get(d)!.n > fit.groups.get(a)!.n ? d : a));
  const difficulty = asked !== null && known.includes(asked) ? asked : most;
  const o = outlook(fit, difficulty)!;
  const round = (ms: number) => Math.round(ms / TARGET_STEP) * TARGET_STEP;
  // All but the longest shots, either way.
  const min = Math.max(TARGET_STEP, round(timeAtChance(o, 0.01)));
  const max = Math.max(min + 4 * TARGET_STEP, round(timeAtChance(o, 0.97)));
  const ms = Math.min(max, Math.max(min, target ?? round(timeAtChance(o, 0.25))));
  const chance = chanceUnder(o, ms);
  const curve = Array.from({ length: 61 }, (_, i) => min + ((max - min) * i) / 60).map((t) => ({ x: t, y: chanceUnder(o, t) }));
  const past = own.filter((s) => s.difficulty === difficulty);
  const beaten = past.filter((s) => s.gameMs <= ms).length;
  return (
    <Card title={title}>
      <label className="flex items-center gap-2 text-sm">
        Your next
        <select className="select select-sm w-auto" value={difficulty} onChange={(e) => {
          setAsked(e.target.value as Difficulty);
          setTarget(null);
        }}>
          {known.map((d) => (
            <option key={d} value={d}>
              {capitalize(d)}
            </option>
          ))}
        </select>
      </label>
      <p>
        in <strong>{formatTime(ms)}</strong> or less: <strong className="text-2xl">{formatChance(chance)}</strong>
      </p>
      <input
        type="range"
        className="range range-primary range-sm w-full"
        min={min}
        max={max}
        step={TARGET_STEP}
        value={ms}
        aria-label="Time to beat"
        aria-valuetext={`${formatTime(ms)}: ${formatChance(chance)}`}
        onChange={(e) => setTarget(Number(e.target.value))}
      />
      <Plot
        label={`Your chance of finishing your next ${difficulty} puzzle within each time.`}
        height={160}
        x={{ from: min, to: max, ticks: [min, (min + max) / 2, max], text: formatTime, name: 'Time allowed' }}
        y={{ from: 0, to: 1, ticks: [0, 0.5, 1], text: (v) => `${v * 100}%` }}
        lines={[{ points: curve, color: 'var(--color-primary)' }]}
        up={ms}
      />
      <p className="text-sm text-base-content/70">
        So far you&apos;ve done it in {beaten} of {past.length} {difficulty} {past.length === 1 ? 'solve' : 'solves'}.{' '}
        {beaten / past.length < chance && fit.verdict === 'faster' && 'The odds are better than that because you keep getting faster.'}
      </p>
      <details className="text-xs text-base-content/70">
        <summary className="w-fit cursor-pointer">The math</summary>
        <p className="mt-1">
          The logarithm of your next time, going by your learning curve, follows Student&apos;s t distribution with {fit.df} degrees of freedom. It&apos;s the game&apos;s time before penalties, on a puzzle of
          middling hardness for its difficulty, solved on your own. It&apos;s an estimate: a hard board or an interrupted evening isn&apos;t in it.
        </p>
      </details>
    </Card>
  );
}

export function PiFromSolvesCard({ solves }: { solves: readonly StatsSolve[] }) {
  const estimate = useMemo(() => piFromTimes(solves.map((s) => s.gameMs)), [solves]);
  const picker = usePick(estimate?.history.length ?? 0);
  const title = <><Pi className="size-5 text-primary" aria-hidden="true" /> π, from your solves</>;
  if (!estimate) {
    return (
      <Card title={title}>
        <NotYet>Your solve times know what π is. Finish {MIN_FOR_PI} puzzles and they&apos;ll tell you.</NotYet>
      </Card>
    );
  }
  const { pi, wobble, history, pairs, coprime, n, rounded } = estimate;
  const [first, last] = [history[0].n, history[history.length - 1].n];
  const off = Math.abs(pi - Math.PI) / Math.PI;
  const at = picker.at === null ? null : history[picker.at];
  return (
    <Card title={title}>
      <p>
        Your solves say π is <strong className="text-2xl">{pi.toFixed(3)}</strong>
        {off < 0.0005 ? '. Uncanny.' : `, off by ${(off * 100).toFixed(1)}%.`}
      </p>
      <Plot
        label={`Your estimate of π after each solve, now ${pi.toFixed(3)}.`}
        x={{ from: first, to: last, ticks: upTo(last).filter((t) => t >= first).concat(first === 1 ? [] : [first]).sort((a, b) => a - b), text: String, name: 'Solves' }}
        y={{ from: 2, to: 4.5, ticks: [2, 3, 4], text: String }}
        across={{ y: Math.PI, text: 'π' }}
        lines={[{ points: history.map((h) => ({ x: h.n, y: h.pi })), color: 'var(--color-primary)' }]}
        pick={{ along: history.map((h) => h.n), ...picker }}
      />
      <Readout>{at ? `After ${at.n} solves: ${at.pi.toFixed(3)}` : `With ${n} solves it's usually within about ${wobble.toFixed(2)}. Every solve helps.`}</Readout>
      {rounded && (
        <p className="text-sm text-base-content/70">
          Suspiciously many of your times end in a 0. Your browser rounds its clock, for privacy, and times that share a factor of 10 push this estimate up.
        </p>
      )}
      <details className="text-xs text-base-content/70">
        <summary className="w-fit cursor-pointer">The math</summary>
        <p className="mt-1">
          Pick two whole numbers at random and the chance they share no factor is 6/π². Your solve times in milliseconds are random enough. Of the {pairs.toLocaleString()} pairs they make, {coprime.toLocaleString()} share no
          factor, so π ≈ √(6 × {pairs.toLocaleString()} / {coprime.toLocaleString()}) = {pi.toFixed(4)}.
        </p>
      </details>
    </Card>
  );
}

/**
 * A color of its own per difficulty, for light and dark themes. Any two can meet on the walk, so they
 * were picked by computer to keep every pair apart, for color-blind players too, on every theme's page.
 */
const WALK_COLORS: Record<Difficulty, string> = {
  trivial: 'light-dark(#3fa66b, #56a700)',
  easy: 'light-dark(#1096e9, #37dfe7)',
  medium: 'light-dark(#6a5d00, #faec25)',
  hard: 'light-dark(#f1660b, #f4a988)',
  expert: 'light-dark(#a20f6b, #fb55b1)',
  fiendish: 'light-dark(#4843aa, #8d90ff)',
};

/** How the walk plays: this long a step, but never longer than this in all. */
const STEP_MS = 80;
const LONGEST_PLAY_MS = 12_000;
/** The most one frame moves it on, so a tab left in the background picks up where it was. */
const LONGEST_FRAME_MS = 100;

const walkPath = (points: readonly [number, number][]) => linePath(points.map(([x, y]): [number, number] => [x * 10, y * 10]));

export function PiWalkCard({ solves }: { solves: readonly StatsSolve[] }) {
  const written = digitsWritten(solves);
  const { points, box, stretches } = useMemo(() => {
    const walk = piWalk(piDigits(Math.min(written, MAX_WALK)));
    // A stretch per solve, each from where the last one stopped.
    const stretches: { difficulty: Difficulty; from: number; to: number; path: string }[] = [];
    let from = 0;
    for (const s of solves) {
      if (from >= walk.points.length - 1) break;
      const to = Math.min(walk.points.length - 1, from + s.digits);
      stretches.push({ difficulty: s.difficulty, from, to, path: walkPath(walk.points.slice(from, to + 1)) });
      from = to;
    }
    return { ...walk, stretches };
  }, [solves, written]);
  const steps = points.length - 1;
  // How many steps in it is, with part of one while playing. Null is the whole walk, as the page opens.
  const [at, setAt] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  // Stops by itself at the end.
  const running = playing && at !== null;
  useEffect(() => {
    if (!running) return;
    const perMs = steps / Math.min(LONGEST_PLAY_MS, steps * STEP_MS);
    let last: number | null = null;
    let frame = requestAnimationFrame(function tick(now) {
      const by = last === null ? 0 : Math.min(LONGEST_FRAME_MS, now - last) * perMs;
      last = now;
      setAt((was) => (was === null || was + by >= steps ? null : was + by));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [running, steps]);
  const title = <><Route className="size-5 text-primary" aria-hidden="true" /> Your π walk</>;
  if (written === 0) {
    return (
      <Card title={title}>
        <NotYet>Finish a puzzle to take your first steps.</NotYet>
      </Card>
    );
  }
  const pad = 20;
  const done = at ?? steps;
  const whole = Math.floor(done);
  const [here, next] = [points[whole], points[Math.min(steps, whole + 1)]];
  const end: [number, number] = [here[0] + (next[0] - here[0]) * (done - whole), here[1] + (next[1] - here[1]) * (done - whole)];
  const [width, height] = [box.width * 10 + 2 * pad, box.height * 10 + 2 * pad];
  const mark = Math.max(width, height) / 80;
  const used = DIFFICULTIES.filter((d) => stretches.some((s) => s.difficulty === d));
  return (
    <Card title={title}>
      <p className="text-sm">
        One step for each of the {written.toLocaleString()} digits you&apos;ve written, following π&apos;s own: a 0 goes right, and each digit after it turns 36° farther around.
        {written > MAX_WALK && ` It stops at ${MAX_WALK.toLocaleString()}.`}
      </p>
      <svg
        viewBox={`${box.x * 10 - pad} ${box.y * 10 - pad} ${width} ${height}`}
        className="max-h-[28rem] w-full"
        role="img"
        aria-label={`A drawing of ${(points.length - 1).toLocaleString()} steps along the digits of π, colored by the difficulty of the puzzle each was written in.`}
      >
        {stretches.filter((s) => s.from < done).map((s) => (
          <path key={s.from} d={s.to <= done ? s.path : walkPath([...points.slice(s.from, whole + 1), end])} fill="none" style={{ stroke: WALK_COLORS[s.difficulty] }} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        ))}
        <circle cx={0} cy={0} r={mark} className="fill-base-100 stroke-base-content" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <circle cx={end[0] * 10} cy={end[1] * 10} r={mark} className="fill-base-content" />
      </svg>
      <button
        type="button"
        className="btn btn-plain btn-sm w-fit"
        aria-label={running ? 'Pause the walk' : 'Play the walk'}
        onClick={() => {
          if (at === null) setAt(0);
          setPlaying(!running);
        }}
      >
        {running ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />} {running ? 'Pause' : 'Play'}
      </button>
      <Legend
        items={[
          { label: 'Start', color: 'var(--color-base-content)', hollow: true },
          { label: 'You are here', color: 'var(--color-base-content)' },
          ...used.map((d) => ({ label: capitalize(d), color: WALK_COLORS[d] })),
        ]}
      />
    </Card>
  );
}
