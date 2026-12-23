import { Numbers, Readout } from './parts';
import { nearest, pointIn, usePick, useWidth } from './useChart';

export interface Bar {
  /** Under the bar; empty to leave it unlabelled. */
  tick: string;
  /** The bar in full, for the line under the chart and the table. */
  name: string;
  value: number;
  /** The value in words. */
  text: string;
}

const HEIGHT = 120;
const BASE = 20;

/** Columns from a common baseline. `marker` draws a line across them, at a share of the width. */
export function Bars({ label, bars, summary, marker }: { label: string; bars: readonly Bar[]; summary: string; marker?: { at: number; text: string } }) {
  const [ref, width] = useWidth();
  const { at, pick, onKeyDown } = usePick(bars.length);
  const top = marker ? 16 : 4;
  const max = Math.max(1, ...bars.map((b) => b.value));
  const slot = width / bars.length;
  const thick = Math.min(24, Math.max(3, slot - 2));
  const centers = bars.map((_, i) => (i + 0.5) * slot);
  const mark = marker && Math.min(width - 1, Math.max(1, marker.at * width));
  return (
    <div className="grid gap-1" ref={ref}>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`${label}. ${summary}`}
        tabIndex={0}
        className="touch-pan-y"
        onKeyDown={onKeyDown}
        onPointerMove={(e) => pick(nearest(centers, pointIn(e)[0]))}
        onPointerDown={(e) => pick(nearest(centers, pointIn(e)[0]))}
        onPointerLeave={(e) => e.pointerType === 'mouse' && pick(null)}
      >
        {bars.map((b, i) => {
          const h = (b.value / max) * (HEIGHT - BASE - top);
          const x = centers[i] - thick / 2;
          const y = HEIGHT - BASE - h;
          const r = Math.min(4, h, thick / 2);
          return (
            <g key={b.name}>
              {b.value > 0 && (
                <path
                  d={`M${x} ${HEIGHT - BASE}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + thick - r}Q${x + thick} ${y} ${x + thick} ${y + r}V${HEIGHT - BASE}Z`}
                  className="fill-primary transition-opacity"
                  opacity={at === null || at === i ? 1 : 0.45}
                />
              )}
              <text x={centers[i]} y={HEIGHT - 5} textAnchor="middle" className="fill-base-content/60 text-[11px]">
                {b.tick}
              </text>
            </g>
          );
        })}
        <line x1={0} x2={width} y1={HEIGHT - BASE + 0.5} y2={HEIGHT - BASE + 0.5} className="stroke-base-300" />
        {marker && mark !== undefined && (
          <>
            <line x1={mark} x2={mark} y1={top} y2={HEIGHT - BASE} className="stroke-base-content" strokeWidth={2} />
            <text x={mark} y={11} textAnchor={mark < 60 ? 'start' : mark > width - 60 ? 'end' : 'middle'} className="fill-base-content text-[11px] font-semibold">
              {marker.text}
            </text>
          </>
        )}
      </svg>
      <Readout>{at === null ? summary : `${bars[at].name}: ${bars[at].text}`}</Readout>
      <Numbers label={label} head={['', '']} rows={bars.map((b) => [b.name, b.text])} />
    </div>
  );
}
