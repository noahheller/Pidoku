import { Link } from 'react-router';
import type { StatsSolve } from '../../api/client';
import { formatTime } from '../../game/format';
import { logTicks, timeTicks } from '../../game/solveStats';
import { Legend, Numbers, Readout } from './parts';
import { linePath, pointIn, usePick, useWidth } from './useChart';

export interface TimePoint {
  solve: StatsSolve;
  ms: number;
  outlier: boolean;
  /** The running average here; null for an outlier or too early to have one. */
  average: number | null;
}

const HEIGHT = 220;
const PAD = { left: 44, right: 10, top: 10, bottom: 22 };

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** A dot per solve, oldest first, with a running average through them. Picking a dot links to its puzzle. */
export function TimesChart({ points, log, averageName, summary }: { points: readonly TimePoint[]; log: boolean; averageName: string; summary: string }) {
  const [ref, width] = useWidth();
  const { at, pick, onKeyDown } = usePick(points.length);
  const times = points.map((p) => p.ms);
  const ticks = log ? logTicks(Math.min(...times), Math.max(...times)) : timeTicks(Math.max(...times));
  const scale = log ? (t: number) => Math.log(Math.max(1, t)) : (t: number) => t;
  const [low, high] = [scale(ticks[0]), scale(ticks[ticks.length - 1])];
  const plot = { w: width - PAD.left - PAD.right, h: HEIGHT - PAD.top - PAD.bottom };
  const y = (t: number) => PAD.top + plot.h * (1 - (scale(t) - low) / (high - low));
  const x = (i: number) => PAD.left + (points.length === 1 ? plot.w / 2 : 6 + ((plot.w - 12) * i) / (points.length - 1));
  const closest = (e: Parameters<typeof pointIn>[0]) => {
    const [px, py] = pointIn(e);
    const off = points.map((p, i) => (x(i) - px) ** 2 + (y(p.ms) - py) ** 2);
    return off.indexOf(Math.min(...off));
  };
  const picked = at === null ? null : points[at];
  const hasOutliers = points.some((p) => p.outlier);
  const averaged = points.filter((p) => p.average !== null);
  return (
    <div className="grid gap-1" ref={ref}>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`Your times, solve by solve. ${summary}`}
        tabIndex={0}
        className="cursor-pointer touch-pan-y"
        onKeyDown={onKeyDown}
        // It stays on the last dot, so the link under the chart can be reached.
        onPointerMove={(e) => e.pointerType === 'mouse' && pick(closest(e))}
        onPointerDown={(e) => pick(closest(e))}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="stroke-base-300" />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" className="fill-base-content/60 text-[11px] tabular-nums">
              {formatTime(t)}
            </text>
          </g>
        ))}
        <text x={x(0)} y={HEIGHT - 5} textAnchor={points.length === 1 ? 'middle' : 'start'} className="fill-base-content/60 text-[11px]">
          {points.length === 1 ? 'Your first solve' : 'First solve'}
        </text>
        {points.length > 1 && (
          <text x={width - PAD.right} y={HEIGHT - 5} textAnchor="end" className="fill-base-content/60 text-[11px]">
            Latest
          </text>
        )}
        {points.map((p, i) => (
          <circle
            key={i}
            cx={x(i)}
            cy={y(p.ms)}
            r={at === i ? 6 : 4}
            className={p.outlier ? 'fill-base-100 stroke-primary' : 'fill-primary stroke-base-100'}
            strokeWidth={p.outlier ? 2 : 1.5}
            opacity={p.outlier || at === i ? 1 : 0.65}
          />
        ))}
        <path
          d={linePath(points.flatMap((p, i) => (p.average === null ? (p.outlier ? [] : [null]) : [[x(i), y(p.average)] as [number, number]])))}
          className="fill-none stroke-base-content"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      <Readout>
        {picked ? (
          <>
            <strong className="text-base-content">{formatTime(picked.ms)}</strong> on {day(picked.solve.completedAt)}
            {picked.outlier && ', left out as an outlier'}
            {picked.average !== null && `, ${averageName} then ${formatTime(picked.average)}`}.{' '}
            <Link to={`/p/${picked.solve.shareCode}`} className="link link-primary">
              Open the puzzle
            </Link>
          </>
        ) : (
          summary
        )}
      </Readout>
      <Legend
        items={[
          { label: 'A solve', color: 'var(--color-primary)' },
          ...(hasOutliers ? [{ label: 'Left out', color: 'var(--color-primary)', hollow: true }] : []),
          ...(averaged.length > 0 ? [{ label: `Running ${averageName}`, color: 'var(--color-base-content)' }] : []),
        ]}
      />
      <Numbers
        label="Your times"
        head={['Finished', 'Time', '']}
        rows={points.map((p) => [day(p.solve.completedAt), formatTime(p.ms), p.outlier ? 'left out' : '']).reverse()}
      />
    </div>
  );
}
