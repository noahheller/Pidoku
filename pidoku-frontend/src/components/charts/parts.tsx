import type { ReactNode } from 'react';

/** The line under a chart: what's picked out, or what the chart says as a whole. Two lines high, so the page doesn't jump. */
export function Readout({ children }: { children: ReactNode }) {
  return <p className="min-h-10 text-sm text-base-content/70">{children}</p>;
}

/** A chart's numbers as a table, for anyone who'd rather read them. */
export function Numbers({ label, head, rows }: { label: string; head: readonly string[]; rows: readonly (readonly ReactNode[])[] }) {
  if (rows.length === 0) return null;
  return (
    <details className="text-xs text-base-content/70">
      <summary className="w-fit cursor-pointer">Show the numbers</summary>
      <div className="mt-2 max-h-64 overflow-auto">
        <table className="table table-xs tabular-nums" aria-label={label}>
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** A key to a chart's colours. */
export function Legend({ items }: { items: readonly { label: ReactNode; color: string; hollow?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-base-content/70">
      {items.map(({ label, color, hollow }, i) => (
        <li key={i} className="flex items-center gap-1.5">
          <span className="size-2.5 shrink-0 rounded-full" style={hollow ? { border: `2px solid ${color}` } : { background: color }} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}
