import { SlidersHorizontal } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { AVERAGES, DEFAULT_TUNING, K_RANGE, MIN_FOR_OUTLIERS, OUTLIER_RULES, snapToPi, TRIM_RANGE, WINDOW_RANGE, type AverageKind, type OutlierRule, type Tuning } from '../game/tuning';

const RULE_NAMES: Record<OutlierRule, string> = { off: 'Keep every solve', tukey: "Tukey's fences", mad: 'Median deviation (MAD)', trim: 'Trim both ends' };
const AVERAGE_NAMES: Record<AverageKind, string> = { mean: 'Mean', median: 'Median', geometric: 'Geometric mean', harmonic: 'Harmonic mean' };

const AVERAGE_NOTES: Record<AverageKind, string> = {
  mean: 'Add them up and divide. One slow solve pulls it up.',
  median: 'The one in the middle. A slow solve hardly moves it.',
  geometric: 'The mean of the logarithms. It suits times, whose slow side has a long tail.',
  harmonic: 'The mean of your speeds, turned back into a time. It leans towards your fast solves, and is never above the geometric mean, which is never above the mean.',
};

/** How the strength slider's number reads: π has its own notch. */
const kText = (k: number) => (k === Math.PI ? 'π' : k.toFixed(1));

/** The supporters' controls for the times chart. Nothing here changes a best time, a count or a leaderboard. */
export function TunePanel({ tuning, onChange }: { tuning: Tuning; onChange: (tuning: Tuning) => void }) {
  const set = (change: Partial<Tuning>) => onChange({ ...tuning, ...change });
  const { outliers } = tuning;
  return (
    <details className="rounded-box bg-base-200 px-3 py-2">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
        <SlidersHorizontal className="size-4 text-secondary" aria-hidden="true" /> Tune
      </summary>
      <div className="mt-3 grid gap-4">
        <Field
          label="Outliers"
          note={
            outliers === 'tukey'
              ? `Leaves out solves more than ${kText(tuning.k)} interquartile ranges past the middle half. Tukey used 1.5; you're allowed π.`
              : outliers === 'mad'
                ? `Leaves out solves more than ${kText(tuning.k)} robust standard deviations from the median.`
                : outliers === 'trim'
                  ? `Leaves out the fastest and slowest ${tuning.trim}%.`
                  : null
          }
        >
          {(id) => (
            <select id={id} className="select select-sm w-full" value={outliers} onChange={(e) => set({ outliers: e.target.value as OutlierRule })}>
              {OUTLIER_RULES.map((r) => (
                <option key={r} value={r}>
                  {RULE_NAMES[r]}
                </option>
              ))}
            </select>
          )}
        </Field>
        {(outliers === 'tukey' || outliers === 'mad') && (
          <Field label={`Strictness: k = ${kText(tuning.k)}`} note={`Lower leaves out more. Judged on the logarithm of the time, with ${MIN_FOR_OUTLIERS} solves or more.`}>
            {(id) => (
              <div>
                <input
                  id={id}
                  type="range"
                  className="range range-primary range-xs w-full"
                  {...K_RANGE}
                  value={tuning.k === Math.PI ? 3.1 : tuning.k}
                  aria-valuetext={kText(tuning.k)}
                  onChange={(e) => set({ k: snapToPi(Number(e.target.value)) })}
                />
                <div className="relative h-4 text-xs text-base-content/60" aria-hidden="true">
                  <span className="absolute left-0">{K_RANGE.min}</span>
                  <span className="absolute -translate-x-1/2 font-semibold text-base-content" style={{ left: `${((Math.PI - K_RANGE.min) / (K_RANGE.max - K_RANGE.min)) * 100}%` }}>
                    π
                  </span>
                  <span className="absolute right-0">{K_RANGE.max}</span>
                </div>
              </div>
            )}
          </Field>
        )}
        {outliers === 'trim' && (
          <Field label={`From each end: ${tuning.trim}%`}>
            {(id) => <input id={id} type="range" className="range range-primary range-xs w-full" {...TRIM_RANGE} value={tuning.trim} onChange={(e) => set({ trim: Number(e.target.value) })} />}
          </Field>
        )}
        <Field label="Average" note={AVERAGE_NOTES[tuning.average]}>
          {(id) => (
            <select id={id} className="select select-sm w-full" value={tuning.average} onChange={(e) => set({ average: e.target.value as AverageKind })}>
              {AVERAGES.map((a) => (
                <option key={a} value={a}>
                  {AVERAGE_NAMES[a]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={`Running average over ${tuning.window} solves`}>
          {(id) => <input id={id} type="range" className="range range-primary range-xs w-full" {...WINDOW_RANGE} value={tuning.window} onChange={(e) => set({ window: Number(e.target.value) })} />}
        </Field>
        <div className="grid gap-2">
          <Toggle label="Logarithmic time axis" checked={tuning.log} onChange={(log) => set({ log })} />
          <Toggle label="Include penalties for mistakes and hints" checked={tuning.penalties} onChange={(penalties) => set({ penalties })} />
          <Toggle label="Leave out party races" checked={tuning.noRaces} onChange={(noRaces) => set({ noRaces })} />
        </div>
        <button type="button" className="btn btn-plain btn-sm w-fit" onClick={() => onChange(DEFAULT_TUNING)}>
          Reset
        </button>
      </div>
    </details>
  );
}

function Field({ label, note, children }: { label: string; note?: string | null; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {note && <p className="text-xs text-base-content/70">{note}</p>}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="toggle toggle-sm toggle-primary" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
