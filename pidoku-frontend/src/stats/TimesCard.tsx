import { ChartScatter } from 'lucide-react';
import { useState } from 'react';
import type { Difficulty } from '../game/difficulty';
import { capitalize, formatTime } from '../game/format';
import { Card } from '../ui/Card';
import { Switch } from '../ui/Switch';
import type { StatsSolve } from './api';
import { Bars } from './charts/Bars';
import { TimesChart } from './charts/TimesChart';
import type { TimeKind } from './solveStats';
import { loadStatsFrame, saveStatsFrame } from './storage';
import type { TimeFrame, Zoom } from './timeFrame';
import { frameText, timesView, type TimesView } from './timesView';
import { TunePanel } from './TunePanel';
import type { Tuning } from './tuning';

const FRAMES: [TimeFrame, string][] = [
  ['30', '30 days'],
  ['90', '90 days'],
  ['365', '1 year'],
  ['all', 'All time'],
];

/** One difficulty's times, solve by solve: how far back to look, where to zoom in and, for a supporter, how the times are weighed up. */
export function TimesCard({
  solves,
  difficulty,
  difficulties,
  onDifficulty,
  kind,
  now,
  tuning,
  onTune,
}: {
  solves: readonly StatsSolve[];
  difficulty: Difficulty;
  difficulties: readonly Difficulty[];
  onDifficulty: (difficulty: Difficulty) => void;
  kind: TimeKind;
  now: Date;
  tuning: Tuning;
  /** Null for a player without the controls. */
  onTune: ((tuning: Tuning) => void) | null;
}) {
  const [frame, setFrame] = useState<TimeFrame>(loadStatsFrame);
  const [zoom, setZoom] = useState<Zoom | null>(null);
  const { eligible, points, averageName, summary, spread } = timesView(solves, { kind, tuning, frame, zoom, now });
  return (
    <Card title={<><ChartScatter className="size-5 text-primary" aria-hidden="true" /> Solve by solve</>}>
      <label className="flex items-center gap-2 text-sm">
        Difficulty
        <select
          className="select select-sm w-auto capitalize"
          value={difficulty}
          onChange={(e) => {
            onDifficulty(e.target.value as Difficulty);
            setZoom(null);
          }}
        >
          {difficulties.map((d) => (
            <option key={d} value={d}>
              {capitalize(d)}
            </option>
          ))}
        </select>
      </label>
      <Switch
        label="Time frame"
        options={FRAMES}
        value={frame}
        onChange={(f) => {
          setFrame(f);
          setZoom(null);
          saveStatsFrame(f);
        }}
      />
      {onTune && <TunePanel tuning={tuning} onChange={onTune} />}
      {eligible === 0 ? (
        <p className="text-sm text-base-content/70">Every solve here was a party race, which you&apos;ve left out.</p>
      ) : points.length === 0 ? (
        <p className="text-sm text-base-content/70">
          No {difficulty} solves {frameText(frame)}.
        </p>
      ) : (
        <>
          <TimesChart
            key={`${difficulty} ${frame}`}
            points={points}
            zoom={zoom}
            onZoom={setZoom}
            whole={points.length === eligible}
            log={tuning.log}
            averageName={averageName}
            summary={summary}
          />
          {spread && <Spread {...spread} difficulty={difficulty} averageName={averageName} log={tuning.log} />}
        </>
      )}
    </Card>
  );
}

/** How many solves took about how long, with their average marked. */
function Spread({ bins, averageMs, averageAt, difficulty, averageName, log }: NonNullable<TimesView['spread']> & { difficulty: Difficulty; averageName: string; log: boolean }) {
  // A tick under every bar would run together on a phone.
  const every = Math.ceil(bins.length / 5);
  return (
    <>
      <h3 className="font-semibold">How they spread</h3>
      <Bars
        label={`${capitalize(difficulty)} solves by time`}
        summary={`Each bar is how many solves took about that long.${log ? ' The bars are evenly wide on a logarithmic axis.' : ''}`}
        marker={{ at: averageAt, text: `${averageName} ${formatTime(averageMs)}` }}
        bars={bins.map((b, i) => ({
          tick: i % every === 0 ? formatTime(b.from) : '',
          name: `${formatTime(b.from)}–${formatTime(b.to)}`,
          value: b.count,
          text: b.count === 1 ? '1 solve' : `${b.count} solves`,
        }))}
      />
    </>
  );
}
