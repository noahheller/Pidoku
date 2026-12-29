import { Numbers, Readout } from './parts';
import { pointIn, usePick } from './useChart';

const SIZE = 220;
const R = 84;
const HOLE = 14;

const hourRange = (h: number) => `${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00`;
const puzzles = (n: number) => `${n} ${n === 1 ? 'puzzle' : 'puzzles'}`;

/** Puzzles finished in each hour, around a 24-hour clock with midnight at the top. A wedge's area is its share. */
export function Dial({ hours }: { hours: readonly number[] }) {
  const { at, pick, onKeyDown } = usePick(24);
  const max = Math.max(1, ...hours);
  const busiest = hours.indexOf(Math.max(...hours));
  const summary = `You finish most puzzles between ${hourRange(busiest).replace('–', ' and ')}.`;
  const point = (hour: number, r: number) => {
    const angle = (hour / 24) * 2 * Math.PI;
    return `${(SIZE / 2 + r * Math.sin(angle)).toFixed(2)} ${(SIZE / 2 - r * Math.cos(angle)).toFixed(2)}`;
  };
  const hourAt = (e: Parameters<typeof pointIn>[0]) => {
    const [x, y] = pointIn(e);
    const angle = Math.atan2(x - SIZE / 2, SIZE / 2 - y);
    return Math.floor((((angle / (2 * Math.PI)) * 24 + 24) % 24));
  };
  return (
    <div className="grid justify-items-center gap-1">
      <svg
        width={SIZE}
        height={SIZE}
        role="img"
        aria-label={`Puzzles finished by hour of the day. ${summary}`}
        tabIndex={0}
        className="touch-pan-y"
        onKeyDown={onKeyDown}
        onPointerMove={(e) => pick(hourAt(e))}
        onPointerDown={(e) => pick(hourAt(e))}
        onPointerLeave={(e) => e.pointerType === 'mouse' && pick(null)}
      >
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} className="fill-none stroke-base-300" />
        {hours.map((n, h) => {
          if (n === 0) return null;
          // Its area goes with the count, so the radius goes with the root.
          const r = Math.sqrt(HOLE ** 2 + (n / max) * (R ** 2 - HOLE ** 2));
          const [from, to] = [h + 0.06, h + 0.94];
          return (
            <path
              key={h}
              d={`M${point(from, HOLE)}L${point(from, r)}A${r} ${r} 0 0 1 ${point(to, r)}L${point(to, HOLE)}A${HOLE} ${HOLE} 0 0 0 ${point(from, HOLE)}Z`}
              className="fill-primary transition-opacity"
              opacity={at === null || at === h ? 1 : 0.45}
            />
          );
        })}
        {[0, 6, 12, 18].map((h) => {
          const [x, y] = point(h, R + 12).split(' ').map(Number);
          return (
            <text key={h} x={x} y={y + 4} textAnchor="middle" className="fill-base-content/60 text-[11px]">
              {h}
            </text>
          );
        })}
      </svg>
      <div className="w-full">
        <Readout>{at === null ? summary : `${hourRange(at)}: ${puzzles(hours[at])}`}</Readout>
        <Numbers label="Puzzles finished by hour" head={['Hour', 'Puzzles']} rows={hours.flatMap((n, h) => (n > 0 ? [[hourRange(h), n]] : []))} />
      </div>
    </div>
  );
}
