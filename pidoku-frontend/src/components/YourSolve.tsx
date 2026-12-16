import { CircleX, Clock, GitCompareArrows, Lightbulb, MonitorSmartphone, Pause, Play, Trophy, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { BreakdownTip, PuzzleBreakdown, YourMove, YourSolveBreakdown } from '../api/client';
import { aTechnique, cellName, compareTechniques, longestThinks, mistakesOf, moveCaption, movesAsEvents, neededPhrase, replayBoard, stepHighlight, thinkByTechnique, tipText } from '../game/breakdown';
import { LESSON_TECHNIQUES } from '../game/practice';
import { formatTime } from '../game/format';
import type { MoveLog } from '../game/moveLog';
import { strategyName } from '../game/strategies';
import { Link } from 'react-router';
import { Board, type BoardHighlight } from './Board';
import { PiSays } from './PiGuide';
import { Card } from './SubPage';

const WITH_LESSON = new Set(LESSON_TECHNIQUES.map((t) => t.strategy));

/** How fast the replay plays: a move every this many ms. */
const PLAY_EVERY_MS = 700;

/**
 * A supporter's own solve set against the solver's (`yours` with its moves): their technique counts
 * beside the solver's, tips from where they spent longest, where their time went by technique, their
 * longest thinks and mistakes, and a replay of their board. Each tip, think and mistake has a "Show"
 * that takes the replay to the moment before it; a tip's also marks the move that was open then.
 *
 * @param local this browser's log of the solve, which has the notes; without it (a log from the
 *              account) the replay shows digits only
 */
export function YourSolve({ breakdown, yours, moves, local }: { breakdown: PuzzleBreakdown; yours: YourSolveBreakdown; moves: YourMove[]; local: MoveLog | null }) {
  const events = useMemo(() => (yours.source === 'device' && local ? local.events : movesAsEvents(moves)), [yours.source, local, moves]);
  const withNotes = yours.source === 'device' && local !== null && !local.notesTruncated;
  const byTechnique = useMemo(() => thinkByTechnique(moves), [moves]);
  const thinks = useMemo(() => longestThinks(moves), [moves]);
  const mistakes = useMemo(() => mistakesOf(moves), [moves]);
  const counts = useMemo(() => compareTechniques(breakdown.techniques, moves), [breakdown.techniques, moves]);
  const tips = yours.tips ?? [];
  const totalThink = byTechnique.reduce((sum, t) => sum + t.thinkMs, 0);
  const placed = moves.filter((m) => m.correct).length;

  // Before move `position`; moves.length is the solved board.
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  // A tip being shown: the replay is at its move, with the move that was open marked.
  const [tip, setTip] = useState<BreakdownTip | null>(null);
  const end = moves.length;
  const move = position < end ? moves[position] : null;
  const board = useMemo(() => {
    const at = replayBoard(breakdown, moves, events, position);
    // The candidates as they could have been, when the tip's move needs them.
    return tip?.step.notes ? { ...at, notes: [...tip.step.notes] } : at;
  }, [breakdown, moves, events, position, tip]);
  const highlight: BoardHighlight | null = tip
    ? stepHighlight(breakdown.size, tip.step)
    : move
      ? { area: [], pattern: [], blockers: [], target: move.cell }
      : null;
  const goTo = (at: number) => {
    setTip(null);
    setPosition(at);
  };

  // Stops by itself at the end.
  const running = playing && position < end;
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => {
      setTip(null);
      setPosition((p) => Math.min(end, p + 1));
    }, PLAY_EVERY_MS);
    return () => window.clearTimeout(timer);
  }, [running, position, end]);

  const toReplay = () => document.getElementById('your-replay')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const show = (m: YourMove) => {
    setPlaying(false);
    goTo(moves.indexOf(m));
    toReplay();
  };
  const showTip = (t: BreakdownTip) => {
    setPlaying(false);
    setPosition(t.move);
    setTip(t);
    toReplay();
  };
  const shownTip = tip ? tipText(breakdown.size, tip, moves[tip.move]) : null;

  return (
    <>
      <Card>
        <p className="flex items-center gap-1.5 text-sm text-base-content/70">
          {yours.source === 'device' ? <MonitorSmartphone className="size-4 shrink-0" aria-hidden="true" /> : <UserRound className="size-4 shrink-0" aria-hidden="true" />}
          {yours.source === 'device' ? 'Your solve as this device recorded it.' : 'Your solve as your account kept it: digits only, no notes.'}
        </p>
        <p>
          {placed} digits in {formatTime(totalThink)} of thinking, with {mistakes.length === 1 ? '1 wrong digit' : `${mistakes.length} wrong digits`}
          {yours.hints && yours.hints.length > 0 ? ` and ${yours.hints.length === 1 ? '1 hint step' : `${yours.hints.length} hint steps`}` : ''}.
        </p>
        {yours.partial && <p className="text-sm text-base-content/70">Part of this solve was on another device, so not every digit is here.</p>}
        {!yours.complete && <p className="text-sm text-base-content/70">Some of your later digits took too long to work out, so they have no technique.</p>}
      </Card>

      {tips.length > 0 && (
        <Card title={<><Lightbulb className="size-5 text-primary" aria-hidden="true" /> Tips for next time</>}>
          <ol className="grid gap-3">
            {tips.map((t, i) => {
              const text = tipText(breakdown.size, t, moves[t.move]);
              // What to look out for, once per technique.
              const firstOfKind = tips.findIndex((other) => other.step.strategy === t.step.strategy) === i;
              return (
                <li key={t.move} className="grid gap-1 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <p>
                      <span className="font-semibold">{text.lead}</span> {text.move}
                    </p>
                    <button type="button" className="btn btn-plain btn-xs shrink-0" onClick={() => showTip(t)}>
                      Show
                    </button>
                  </div>
                  {text.lookFor && firstOfKind && (
                    <p className="text-base-content/70">
                      Look out for {aTechnique(t.step.strategy)}: {text.lookFor}
                      {WITH_LESSON.has(t.step.strategy) && (
                        <>
                          {' '}
                          <Link to={`/practice/${t.step.strategy}`} className="link link-primary">
                            Practice it
                          </Link>
                        </>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      {counts.length > 0 && (
        <Card title={<><GitCompareArrows className="size-5 text-primary" aria-hidden="true" /> Techniques: the solver and you</>}>
          <table className="table table-sm">
            <thead>
              <tr>
                <th>Technique</th>
                <th className="text-right">Solver</th>
                <th className="text-right">You</th>
              </tr>
            </thead>
            <tbody>
              {counts.map((row) => (
                <tr key={row.strategy}>
                  <td>{strategyName(row.strategy) ?? row.strategy}</td>
                  <td className="text-right tabular-nums">{row.solver}</td>
                  <td className={`text-right tabular-nums ${row.you !== row.solver ? 'font-semibold' : ''}`}>{row.you}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-base-content/60">
            Each digit counts the technique that placed it, and each elimination counts once, for the first digit that needed it. Taking a harder route than the solver shows up as more of a harder technique.
          </p>
        </Card>
      )}

      {byTechnique.length > 0 && (
        <Card title={<><Clock className="size-5 text-primary" aria-hidden="true" /> Where your time went</>}>
          <ul className="grid gap-2" aria-label="Thinking time by what each digit needed">
            {byTechnique.map((t) => (
              <li key={t.strategy} className="grid gap-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span>
                    {strategyName(t.strategy) ?? t.strategy} <span className="text-base-content/60">×{t.count}</span>
                  </span>
                  <span className="tabular-nums">{formatTime(t.thinkMs)}</span>
                </div>
                <div className="h-2 rounded-full bg-base-200" aria-hidden="true">
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${totalThink > 0 ? Math.max(2, (t.thinkMs / totalThink) * 100) : 0}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-base-content/60">Each digit counts the time since your previous one, under what the board needed for it.</p>
        </Card>
      )}

      {thinks.length > 0 && (
        <Card title={<><Pause className="size-5 text-primary" aria-hidden="true" /> Longest time spent thinking</>}>
          <ol className="grid gap-2">
            {thinks.map((m) => (
              <MoveRow key={`${m.t}:${m.cell}`} onShow={() => show(m)}>
                <span className="font-semibold tabular-nums">{formatTime(m.thinkMs)}</span> before the {m.digit} in {cellName(breakdown.size, m.cell)}
                {neededPhrase(m.strategy, m.direct) && <>, which needed {neededPhrase(m.strategy, m.direct)}</>}.
              </MoveRow>
            ))}
          </ol>
        </Card>
      )}

      {mistakes.length > 0 && (
        <Card title={<><CircleX className="size-5 text-error" aria-hidden="true" /> Wrong digits</>}>
          <ol className="grid gap-2">
            {mistakes.map((m) => (
              <MoveRow key={`${m.t}:${m.cell}`} onShow={() => show(m)}>
                A {m.digit} in {cellName(breakdown.size, m.cell)} at {formatTime(m.t)}
                {neededPhrase(m.strategy, m.direct) && <>, when the board needed {neededPhrase(m.strategy, m.direct)}</>}.
              </MoveRow>
            ))}
          </ol>
        </Card>
      )}

      <section id="your-replay" className="grid scroll-mt-4 gap-3" aria-labelledby="your-replay-title">
        <h2 id="your-replay-title" className="flex flex-wrap items-center gap-2 text-sm text-base-content/70">
          {move ? (
            <>
              <span className="tabular-nums">
                Move {position + 1} of {end}
              </span>
              <span className="tabular-nums">at {formatTime(move.t)}</span>
              {tip ? (
                <span className="badge badge-sm badge-primary gap-1">
                  <Lightbulb className="size-3" aria-hidden="true" /> Tip: {strategyName(tip.step.strategy) ?? tip.step.strategy}
                </span>
              ) : (
                move.strategy && (
                  <span className={`badge badge-sm ${move.correct ? 'badge-outline' : 'badge-error'}`}>{strategyName(move.strategy) ?? move.strategy}</span>
                )
              )}
            </>
          ) : (
            <span className="flex items-center gap-1.5">
              <Trophy className="size-4 text-success" aria-hidden="true" /> Solved
            </span>
          )}
        </h2>
        <PiSays mood={move ? 'talk' : 'happy'}>
          <p aria-live="polite">{shownTip ? `${shownTip.lead} ${shownTip.move}` : move ? moveCaption(breakdown.size, move) : 'And that was your solve.'}</p>
          {shownTip?.lookFor && <p className="mt-1 text-sm">Look out for this: {shownTip.lookFor}</p>}
          {tip?.step.notes ? (
            <p className="mt-1 text-xs text-base-content/60">The notes are the candidates as they could have been then. The dashed cells lose candidates.</p>
          ) : (
            move && withNotes && !tip && <p className="mt-1 text-xs text-base-content/60">The notes are yours, as they were then.</p>
          )}
        </PiSays>
        <div className="flex justify-center">
          <Board state={board} onSelect={() => {}} highlight={highlight} />
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="btn btn-primary btn-sm btn-square"
            aria-label={running ? 'Pause the replay' : 'Play the replay'}
            onClick={() => {
              if (!running && position >= end) goTo(0);
              setTip(null);
              setPlaying(!running);
            }}
          >
            {running ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
          </button>
          <input
            type="range"
            className="range range-primary range-sm grow"
            min={0}
            max={end}
            value={position}
            aria-label="Replay position"
            aria-valuetext={move ? `Move ${position + 1} of ${end}` : 'Solved'}
            onChange={(e) => {
              setPlaying(false);
              goTo(Number(e.target.value));
            }}
          />
        </div>
      </section>
    </>
  );
}

function MoveRow({ onShow, children }: { onShow: () => void; children: ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-2 text-sm">
      <span>{children}</span>
      <button type="button" className="btn btn-plain btn-xs shrink-0" onClick={onShow}>
        Show
      </button>
    </li>
  );
}
