import type { ReactNode } from 'react';

/** One number in a row of stat tiles, inside a `<dl>`. */
export function Tile({ icon, label, value, note }: { icon?: ReactNode; label: string; value: string; note?: string }) {
  return (
    <div className="grid gap-0.5 rounded-box border border-base-300 bg-base-100 p-3">
      <dt className="flex items-center gap-1 text-xs font-semibold tracking-wide text-base-content/60 uppercase">
        {icon} {label}
      </dt>
      <dd className="text-2xl font-bold tabular-nums">
        {value} {note && <span className="text-sm font-normal text-base-content/60">{note}</span>}
      </dd>
    </div>
  );
}
