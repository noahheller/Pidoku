import { CALENDAR_LEVELS, calendarLevel, formatDuration, type CalendarDay } from '../../game/solveStats';
import { formatDate } from '../../game/format';
import { Legend, Numbers, Readout } from './parts';
import { pointIn, tint, usePick, useWidth } from './useChart';

const SHADES = ['var(--color-base-200)', tint(0.3), tint(0.5), tint(0.75), tint(1)];
const TOP = 16;

/** A square per day, a column per week: the darker, the longer played. */
export function Calendar({ weeks, summary }: { weeks: readonly CalendarDay[][]; summary: string }) {
  const [ref, width] = useWidth();
  const days = weeks.flat();
  const { at, pick, onKeyDown } = usePick(days.length);
  const step = Math.min(20, width / weeks.length);
  const dayAt = (e: Parameters<typeof pointIn>[0]) => {
    const [x, y] = pointIn(e);
    const week = Math.floor(x / step);
    const day = Math.floor((y - TOP) / step);
    if (day < 0 || day > 6 || week < 0 || !weeks[week]?.[day]) return null;
    return week * 7 + day;
  };
  const describe = (d: CalendarDay) => `${formatDate(d.date)}: ${d.solves === 0 ? 'no puzzles finished' : `${formatDuration(d.ms)}, ${d.solves} ${d.solves === 1 ? 'puzzle' : 'puzzles'}`}`;
  return (
    <div className="grid gap-1" ref={ref}>
      <svg
        width={width}
        height={TOP + step * 7}
        role="img"
        aria-label={`Play time by day. ${summary}`}
        tabIndex={0}
        className="touch-pan-y"
        onKeyDown={onKeyDown}
        onPointerMove={(e) => pick(dayAt(e))}
        onPointerDown={(e) => pick(dayAt(e))}
        onPointerLeave={(e) => e.pointerType === 'mouse' && pick(null)}
      >
        {weeks.map((week, w) => {
          // Named at the first week that starts in it, unless there's no room before the edge.
          const month = week[0].date.slice(0, 7);
          const named = (w === 0 ? weeks[1]?.[0].date.slice(0, 7) === month : weeks[w - 1][0].date.slice(0, 7) !== month) && (weeks.length - w) * step > 22;
          return (
            <g key={week[0].date}>
              {named && (
                <text x={w * step} y={10} className="fill-base-content/60 text-[11px]">
                  {new Date(`${week[0].date}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' })}
                </text>
              )}
              {week.map((d, i) => (
                <rect
                  key={d.date}
                  x={w * step + 1}
                  y={TOP + i * step + 1}
                  width={step - 2}
                  height={step - 2}
                  rx={2}
                  fill={SHADES[calendarLevel(d.ms)]}
                  className={at === w * 7 + i ? 'stroke-base-content' : ''}
                  strokeWidth={1.5}
                />
              ))}
            </g>
          );
        })}
      </svg>
      <Readout>{at === null ? summary : describe(days[at])}</Readout>
      <Legend items={CALENDAR_LEVELS.map((label, i) => ({ label, color: SHADES[i] }))} />
      <Numbers label="Play time by day" head={['Day', 'Played', 'Puzzles']} rows={days.filter((d) => d.solves > 0).reverse().map((d) => [formatDate(d.date), formatDuration(d.ms), d.solves])} />
    </div>
  );
}
