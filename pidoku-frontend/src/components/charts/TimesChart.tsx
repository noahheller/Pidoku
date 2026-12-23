import { ZoomIn, ZoomOut } from 'lucide-react';
import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Link } from 'react-router';
import type { StatsSolve } from '../../api/client';
import { formatTime } from '../../game/format';
import { logTicks, timeTicks } from '../../game/solveStats';
import { MIN_ZOOM, shownBy, zoomIn, zoomOut, zoomTo, type Zoom } from '../../game/timeFrame';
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

/** A pointer has to move this far across to be a drag rather than a tap. */
const DRAG = 8;

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * A dot per solve, oldest first, with a running average through them. Picking a dot links to its
 * puzzle. It zooms by dragging across it, with the buttons, or with + and − once it has focus.
 */
export function TimesChart({
  points: all,
  zoom,
  onZoom,
  whole,
  log,
  averageName,
  summary,
}: {
  /** Every solve there is to show, in the zoom or not. */
  points: readonly TimePoint[];
  zoom: Zoom | null;
  onZoom: (zoom: Zoom | null) => void;
  /** `points` go back to the player's first solve. */
  whole: boolean;
  log: boolean;
  averageName: string;
  summary: string;
}) {
  const [ref, width] = useWidth();
  const finished = all.map((p) => Date.parse(p.solve.completedAt));
  const shown = shownBy(zoom, finished);
  const [first, last] = shown;
  const points = all.slice(first, last + 1);
  const { at, pick, onKeyDown: onPickKey } = usePick(points.length);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const isZoomed = points.length < all.length;
  /** Keeps the same solve picked out, if it's still there. */
  const zoomKeeping = (next: Zoom | null) => {
    const [nextFirst, nextLast] = shownBy(next, finished);
    const solve = at === null ? -1 : first + at;
    pick(solve >= nextFirst && solve <= nextLast ? solve - nextFirst : null);
    onZoom(next);
  };
  const closer = () => zoomKeeping(zoomIn(shown, at === null ? null : first + at, finished));
  const wider = () => zoomKeeping(zoomOut(shown, finished));
  const onKeyDown = (e: KeyboardEvent) => {
    // Ctrl and ⌘ with these are the browser's own zoom.
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === '+' || e.key === '=') closer();
    else if (e.key === '-') wider();
    else onPickKey(e);
  };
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
  const dragging = drag !== null && Math.abs(drag.to - drag.from) >= DRAG;
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (drag) setDrag({ from: drag.from, to: Math.min(width - PAD.right, Math.max(PAD.left, pointIn(e)[0])) });
    else if (e.pointerType === 'mouse') pick(closest(e));
  };
  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    pick(closest(e));
    const from = Math.min(width - PAD.right, Math.max(PAD.left, pointIn(e)[0]));
    setDrag({ from, to: from });
    // So a drag can end outside the chart.
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerUp = () => {
    setDrag(null);
    if (!drag || !dragging) return;
    const [left, right] = [Math.min(drag.from, drag.to), Math.max(drag.from, drag.to)];
    const over = points.flatMap((_, i) => (x(i) >= left && x(i) <= right ? [first + i] : []));
    if (over.length < MIN_ZOOM || over.length === points.length) return;
    pick(null);
    onZoom(zoomTo([over[0], over[over.length - 1]], finished));
  };
  const picked = at === null ? null : points[at];
  const hasOutliers = points.some((p) => p.outlier);
  const averaged = points.filter((p) => p.average !== null);
  return (
    <div className="grid gap-1" ref={ref}>
      {all.length > MIN_ZOOM && (
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" className="btn btn-plain btn-square btn-sm" aria-label="Zoom in" disabled={points.length <= MIN_ZOOM} onClick={closer}>
            <ZoomIn className="size-4" aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-plain btn-square btn-sm" aria-label="Zoom out" disabled={!isZoomed} onClick={wider}>
            <ZoomOut className="size-4" aria-hidden="true" />
          </button>
          {isZoomed ? (
            <button type="button" className="btn btn-plain btn-sm" onClick={() => zoomKeeping(null)}>
              Reset zoom
            </button>
          ) : (
            <span className="ml-1 text-xs text-base-content/60">Or drag across the chart.</span>
          )}
        </div>
      )}
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`Your times, solve by solve. ${summary}`}
        tabIndex={0}
        className="cursor-crosshair touch-pan-y select-none"
        onKeyDown={onKeyDown}
        // It stays on the last dot, so the link under the chart can be reached.
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        // A finger that turned out to be scrolling the page.
        onPointerCancel={() => setDrag(null)}
      >
        {dragging && <rect x={Math.min(drag.from, drag.to)} y={PAD.top} width={Math.abs(drag.to - drag.from)} height={plot.h} className="fill-primary/15" />}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="stroke-base-300" />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" className="fill-base-content/60 text-[11px] tabular-nums">
              {formatTime(t)}
            </text>
          </g>
        ))}
        <text x={x(0)} y={HEIGHT - 5} textAnchor={points.length === 1 ? 'middle' : 'start'} className="fill-base-content/60 text-[11px]">
          {!whole || first > 0 ? day(points[0].solve.completedAt) : points.length === 1 ? 'Your first solve' : 'First solve'}
        </text>
        {points.length > 1 && (
          <text x={width - PAD.right} y={HEIGHT - 5} textAnchor="end" className="fill-base-content/60 text-[11px]">
            {last < all.length - 1 ? day(points[points.length - 1].solve.completedAt) : 'Latest'}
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
