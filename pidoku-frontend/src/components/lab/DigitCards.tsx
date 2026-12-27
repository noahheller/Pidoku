import { Gauge, Grid3x3, Hourglass } from 'lucide-react';
import { useMemo } from 'react';
import type { DigitSolve } from '../../api/client';
import { boardOrder, digitSpeeds, MIN_FOR_CURVE, MIN_FOR_HEATMAP, MIN_FOR_SPEEDS, solveCurve } from '../../game/digitStats';
import { Card } from '../../ui/Card';
import { Legend, Numbers, Readout } from '../charts/parts';
import { Plot } from '../charts/Plot';
import { pointIn, tint, usePick, useWidth } from '../charts/useChart';
import { NotYet } from './SolveCards';

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** The cards that go by a supporter's kept solves, digit by digit. */
export function DigitCards({ solves }: { solves: readonly DigitSolve[] }) {
  return (
    <>
      <CurveCard solves={solves} />
      <SpeedsCard solves={solves} />
      <OrderCard solves={solves} />
    </>
  );
}

const TENTHS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'last'];

function kept(solves: readonly DigitSolve[]): string {
  return solves.length === 0 ? "You don't have any yet: each puzzle you finish as a supporter is kept from here on." : `You have ${solves.length} so far.`;
}

function CurveCard({ solves }: { solves: readonly DigitSolve[] }) {
  const curve = useMemo(() => solveCurve(solves), [solves]);
  const picker = usePick(curve?.points.length ?? 0);
  const title = <><Hourglass className="size-5 text-primary" aria-hidden="true" /> The shape of a solve</>;
  if (!curve) {
    return (
      <Card title={title}>
        <NotYet>
          How the board fills up as you go. It needs {MIN_FOR_CURVE} solves kept digit by digit, start to finish. {kept(solves)}
        </NotYet>
      </Card>
    );
  }
  const { points, slowest } = curve;
  const at = picker.at === null ? null : points[picker.at];
  const half = points.find((p) => p.filled >= 0.5)!;
  return (
    <Card title={title}>
      <p className="text-sm">
        Half your digits are in by about {percent(half.time)} of the way through. The slowest stretch is usually the {TENTHS[Math.round(slowest.from * 10)]} tenth of your digits, which takes{' '}
        {percent(slowest.share)} of the time.
      </p>
      <Plot
        label="How much of the board you've filled as a solve goes on."
        x={{ from: 0, to: 1, ticks: [0, 0.25, 0.5, 0.75, 1], text: percent, name: 'Time Elapsed' }}
        y={{ from: 0, to: 1, ticks: [0, 0.5, 1], text: percent }}
        band={points.map((p) => ({ x: p.time, low: p.low, high: p.high }))}
        lines={[{ points: points.map((p) => ({ x: p.time, y: p.filled })), color: 'var(--color-primary)' }]}
        pick={{ along: points.map((p) => p.time), ...picker }}
      />
      <Readout>
        {at ? `${percent(at.time)} of the way through, you've usually filled ${percent(at.filled)}, and half the time between ${percent(at.low)} and ${percent(at.high)}.` : `From ${curve.solves} solves, each stretched to the same length. Reading the board and filling in notes count as time, so a slow stretch doesn't need to be a hard one.`}
      </Readout>
      <Legend items={[{ label: 'Your usual solve', color: 'var(--color-primary)' }, { label: 'The middle half of them', color: tint(0.25) }]} />
      <Numbers label="How the board fills up" head={['Time Elapsed', 'Filled', 'Middle half']} rows={points.map((p) => [percent(p.time), percent(p.filled), `${percent(p.low)}–${percent(p.high)}`])} />
    </Card>
  );
}

function SpeedsCard({ solves }: { solves: readonly DigitSolve[] }) {
  const speeds = useMemo(() => digitSpeeds(solves), [solves]);
  const title = <><Gauge className="size-5 text-primary" aria-hidden="true" /> Digit speeds</>;
  if (!speeds) {
    return (
      <Card title={title}>
        <NotYet>
          Which digits you find quickest. It needs {MIN_FOR_SPEEDS} kept solves in which we know when you filled in notes, so that isn&apos;t taken for thinking. {kept(solves.filter((s) => s.notesKnown))}
        </NotYet>
      </Card>
    );
  }
  const { digits, doubled } = speeds;
  const reach = Math.max(0.1, ...digits.filter((d) => d.clear).map((d) => Math.abs(d.relative - 1)));
  const signed = (relative: number) => {
    const by = Math.round((relative - 1) * 100);
    return by === 0 ? 'as usual' : `${Math.abs(by)}% ${by > 0 ? 'longer' : 'quicker'}`;
  };
  return (
    <Card title={title}>
      <p className="text-sm">
        {doubled === null
          ? 'Too few digits yet to set the doubled 1s and 5s against the rest.'
          : doubled.verdict === 'unsure'
            ? "The doubled 1s and 5s against the rest: can't tell. Any difference is within what chance would do."
            : `The doubled 1s and 5s take you ${signed(doubled.ratio)} than the rest (likely between ${signed(doubled.verdict === 'slower' ? doubled.low : doubled.high)} and ${signed(doubled.verdict === 'slower' ? doubled.high : doubled.low)}).`}
      </p>
      {digits.some((d) => d.clear) ? (
        <>
      <ul className="grid gap-1.5" aria-label="How long each digit takes against your usual">
        {digits.map((d) => {
          const width = (Math.abs(d.relative - 1) / reach) * 50;
          return (
            <li key={d.digit} className="grid grid-cols-[1.25rem_1fr_6rem] items-center gap-2 text-sm">
              <span className="casual text-lg leading-none">{d.digit}</span>
              <span className="relative h-3" aria-hidden="true">
                <span className="absolute inset-y-0 left-1/2 w-px bg-base-content/40" />
                {d.clear && <span
                  className={`absolute inset-y-0 ${d.digit === 1 || d.digit === 5 ? 'bg-primary' : 'bg-base-content/40'} ${d.relative >= 1 ? 'left-1/2 rounded-r-sm' : 'right-1/2 rounded-l-sm'}`}
                  style={{ width: `${width}%` }}
                />}
              </span>
              <span className="text-right text-xs text-base-content/70">{d.clear ? signed(d.relative) : 'no clear gap'}</span>
            </li>
          );
        })}
      </ul>
      <Legend items={[{ label: 'Doubled digits', color: 'var(--color-primary)' }, { label: 'The rest', color: 'color-mix(in oklab, var(--color-base-content) 40%, transparent)' }]} />
        </>
      ) : (
        <p className="text-sm">No single digit stands out as slow or quick for you.</p>
      )}
      <p className="text-xs text-base-content/60">
        From {speeds.solves} solves. Each digit is set against your usual at the same difficulty and the same point of the solve, since anything is quick on a nearly full board. A digit only gets a bar when the gap is more than chance would explain. Hints, slips
        and filling in notes are left out.
      </p>
      <Numbers label="Digit speeds" head={['Digit', 'Typical think', 'Against usual', 'Times']} rows={digits.map((d) => [d.digit, `${(d.paceMs / 1000).toFixed(1)} s`, d.clear ? signed(d.relative) : 'no clear gap', d.count])} />
    </Card>
  );
}

function OrderCard({ solves }: { solves: readonly DigitSolve[] }) {
  const order = useMemo(() => boardOrder(solves), [solves]);
  const [ref, width] = useWidth();
  const picker = usePick(81);
  const title = <><Grid3x3 className="size-5 text-primary" aria-hidden="true" /> Where you start</>;
  if (!order) {
    return (
      <Card title={title}>
        <NotYet>
          Which cells you tend to fill first and last. It needs {MIN_FOR_HEATMAP} solves kept digit by digit, start to finish. {kept(solves)}
        </NotYet>
      </Card>
    );
  }
  if (!order.habit) {
    return (
      <Card title={title}>
        <NotYet>
          Nowhere in particular, as far as {order.solves} solves can tell: the order you fill cells in looks no different from a shuffled one. If a habit shows up, so will a map of it.
        </NotYet>
      </Card>
    );
  }
  const { size, cells } = order;
  const known = cells.filter((c) => c !== null);
  const [low, high] = [Math.min(...known), Math.max(...known)];
  // The spread between cells is small next to 0 to 1, so the shades cover just what there is.
  const shade = (c: number) => tint(1 - 0.88 * (high === low ? 0.5 : (c - low) / (high - low)));
  const side = Math.min(320, width);
  const step = side / size;
  const name = (i: number) => `Row ${Math.floor(i / size) + 1}, column ${(i % size) + 1}`;
  const cellAt = (e: Parameters<typeof pointIn>[0]) => {
    const [col, row] = pointIn(e).map((v) => Math.min(size - 1, Math.max(0, Math.floor(v / step))));
    return row * size + col;
  };
  const say = (i: number) => {
    const c = cells[i];
    return c === null ? 'too few solves to say' : `usually filled ${percent(c)} of the way through your digits`;
  };
  return (
    <Card title={title}>
      <div className="grid justify-items-center" ref={ref}>
        <svg
          width={side}
          height={side}
          role="img"
          aria-label="The board, shaded by how early you tend to fill each cell."
          tabIndex={0}
          className="touch-pan-y"
          onKeyDown={picker.onKeyDown}
          onPointerMove={(e) => picker.pick(cellAt(e))}
          onPointerDown={(e) => picker.pick(cellAt(e))}
          onPointerLeave={(e) => e.pointerType === 'mouse' && picker.pick(null)}
        >
          {cells.map((c, i) => (
            <rect
              key={i}
              x={(i % size) * step + 1}
              y={Math.floor(i / size) * step + 1}
              width={step - 2}
              height={step - 2}
              rx={3}
              fill={c === null ? 'none' : shade(c)}
              className={picker.at === i ? 'stroke-base-content' : c === null ? 'stroke-base-300' : ''}
              strokeWidth={picker.at === i ? 2 : 1}
            />
          ))}
          {[3, 6].map((k) => (
            <g key={k} className="stroke-base-content/60">
              <line x1={k * step} x2={k * step} y1={0} y2={side} />
              <line y1={k * step} y2={k * step} x1={0} x2={side} />
            </g>
          ))}
        </svg>
      </div>
      <Readout>{picker.at === null ? `From ${order.solves} solves. The pattern is stronger than chance would make, though any one cell can still be luck.` : `${name(picker.at)}: ${say(picker.at)}.`}</Readout>
      <div className="flex items-center gap-2 text-xs text-base-content/70">
        Early
        <span className="h-2 w-28 rounded-full" style={{ background: `linear-gradient(to right, ${tint(1)}, ${tint(0.12)})` }} aria-hidden="true" />
        Late
      </div>
      <Numbers label="How early you fill each cell" head={['Cell', 'Filled at']} rows={cells.flatMap((c, i) => (c === null ? [] : [[name(i), percent(c)]]))} />
    </Card>
  );
}
