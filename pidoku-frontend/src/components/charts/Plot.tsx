import type { ReactNode } from 'react';
import { linePath, nearest, pointIn, useWidth, type usePick } from './useChart';

const PAD = { left: 40, right: 12, top: 10, bottom: 34 };

export interface PlotLine {
  points: readonly { x: number; y: number }[];
  color: string;
}

interface Props {
  label: string;
  height?: number;
  /** The range of each axis, and where its labels go. */
  x: { from: number; to: number; ticks: readonly number[]; text: (value: number) => string; name: string };
  y: { from: number; to: number; ticks: readonly number[]; text: (value: number) => string };
  lines?: readonly PlotLine[];
  /** A shaded band. */
  band?: readonly { x: number; low: number; high: number }[];
  dots?: readonly { x: number; y: number }[];
  /** A line across at one height, with a word on it. */
  across?: { y: number; text: string };
  /** A line up at one place, with a dot on the first line there. */
  up?: number;
  /** Picking along the x axis, with the places that can be picked. */
  pick?: { along: readonly number[] } & ReturnType<typeof usePick>;
}

/** A line chart with one axis each way: for the Lab. What's outside the y range is left off. */
export function Plot({ label, height = 200, x, y, lines = [], band, dots = [], across, up, pick }: Props) {
  const [ref, width] = useWidth();
  const plot = { w: width - PAD.left - PAD.right, h: height - PAD.top - PAD.bottom };
  const px = (v: number) => PAD.left + (plot.w * (v - x.from)) / (x.to - x.from || 1);
  const py = (v: number) => PAD.top + plot.h * (1 - (v - y.from) / (y.to - y.from || 1));
  const inside = (v: number) => v >= y.from && v <= y.to;
  const choose = (e: Parameters<typeof pointIn>[0]) => pick?.pick(nearest(pick.along.map(px), pointIn(e)[0]));
  const crosshair = pick && pick.at !== null ? pick.along[pick.at] : up;
  const marks: ReactNode[] = [];
  if (crosshair !== undefined) {
    marks.push(<line key="up" x1={px(crosshair)} x2={px(crosshair)} y1={PAD.top} y2={PAD.top + plot.h} className="stroke-base-content/50" />);
    for (const [i, line] of lines.entries()) {
      const there = line.points[nearest(line.points.map((p) => p.x), crosshair)];
      if (there && inside(there.y)) marks.push(<circle key={i} cx={px(crosshair)} cy={py(there.y)} r={5} fill={line.color} className="stroke-base-100" strokeWidth={2} />);
    }
  }
  return (
    <div ref={ref}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={label}
        className="touch-pan-y"
        {...(pick && {
          tabIndex: 0,
          onKeyDown: pick.onKeyDown,
          onPointerMove: choose,
          onPointerDown: choose,
          onPointerLeave: (e: React.PointerEvent) => e.pointerType === 'mouse' && pick.pick(null),
        })}
      >
        {y.ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={py(t)} y2={py(t)} className="stroke-base-300" />
            <text x={PAD.left - 6} y={py(t) + 4} textAnchor="end" className="fill-base-content/60 text-[11px] tabular-nums">
              {y.text(t)}
            </text>
          </g>
        ))}
        {x.ticks.map((t, i) => (
          <text key={t} x={px(t)} y={height - 20} textAnchor={i === 0 ? 'start' : i === x.ticks.length - 1 ? 'end' : 'middle'} className="fill-base-content/60 text-[11px] tabular-nums">
            {x.text(t)}
          </text>
        ))}
        <text x={PAD.left + plot.w / 2} y={height - 4} textAnchor="middle" className="fill-base-content/60 text-[11px]">
          {x.name}
        </text>
        {band && band.length > 0 && (
          <path d={`${linePath([...band.map((p): [number, number] => [px(p.x), py(p.high)]), ...band.toReversed().map((p): [number, number] => [px(p.x), py(p.low)])])}Z`} className="fill-primary" opacity={0.18} />
        )}
        {dots.map((d, i) => inside(d.y) && <circle key={i} cx={px(d.x)} cy={py(d.y)} r={4} className="fill-primary stroke-base-100" strokeWidth={1.5} opacity={0.65} />)}
        {across && (
          <>
            <line x1={PAD.left} x2={width - PAD.right} y1={py(across.y)} y2={py(across.y)} className="stroke-secondary" strokeWidth={2} />
            <text x={width - PAD.right} y={py(across.y) - 6} textAnchor="end" className="fill-base-content text-[12px] font-semibold">
              {across.text}
            </text>
          </>
        )}
        {lines.map((line, i) => (
          <path key={i} d={linePath(line.points.map((p) => (inside(p.y) ? [px(p.x), py(p.y)] : null)))} fill="none" stroke={line.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {marks}
      </svg>
    </div>
  );
}
