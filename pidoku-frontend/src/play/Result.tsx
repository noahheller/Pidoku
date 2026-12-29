import { CircleAlert, CircleX, CloudOff, Flame, Lightbulb, PencilLine, Sparkles, Timer, Trophy } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { recordEvent } from '../api/events';
import { dailyNumber, shareLine, shareUrl } from '../game/daily';
import { DAILY_DIFFICULTIES } from '../game/difficulty';
import { formatPenalty, formatTime } from '../game/format';
import { canAutoNote } from '../game/game';
import type { MoveLog } from '../game/moveLog';
import { mistakePenaltyMs } from '../game/penalties';
import type { PuzzleDef } from '../game/puzzleFile';
import { LeaderboardView } from '../leaderboard/Leaderboard';
import { useStreak } from '../player/useStreak';
import { CopyButton } from '../ui/CopyButton';
import { ShareButton } from '../ui/ShareButton';
import type { Recorded } from './attempt';
import { GooglePrompt } from './GooglePrompt';
import { NamePrompt } from './NamePrompt';
import { NextDailyButton } from './NextDailyButton';
import { SolveBreakdown } from './SolveBreakdown';

interface ResultProps {
  puzzle: PuzzleDef;
  /** The game's own timer, shown when the server's time isn't known. */
  elapsedMs: number;
  mistakes: number;
  /** Auto notes was used (only offered on Expert and Fiendish, where the result says either way). */
  autoNotesUsed: boolean;
  /** Hint steps revealed. */
  hintsUsed: number;
  /** What the leaderboards add to the time for mistakes and hints; 0 for a puzzle that isn't ranked. */
  penaltyMs: number;
  recorded: Recorded;
  /** This browser's log of the solve (see useMoveLog), for the line about how the player solved it. */
  solveLog?: () => MoveLog | null;
  onExit: () => void;
}

/**
 * Shown above the board once the puzzle is solved: the time (as saved on the server, when it has it),
 * mistakes, for a daily the streak, the leaderboard and a button to the next daily, and a line to
 * share with friends. The first time a solve is recorded, it also asks for the name friends will
 * see. A player without a Google account is asked to sign in: on a puzzle with a leaderboard, to be
 * ranked for everyone; otherwise once there's a streak worth keeping.
 */
export function Result({ puzzle, elapsedMs, mistakes, autoNotesUsed, hintsUsed, penaltyMs, recorded, solveLog, onExit }: ResultProps) {
  const isRecorded = recorded.status === 'recorded';
  // Bumped after signing in with Google, to load the streak and the leaderboard again for that player.
  const [signIns, setSignIns] = useState(0);
  // Only once the solve is recorded: it's computed from recorded solves.
  const streak = useStreak(isRecorded && puzzle.dailyDate !== undefined, signIns);
  const dailyDifficulty = DAILY_DIFFICULTIES.find((d) => d === puzzle.difficulty?.toLowerCase());
  const time = isRecorded ? recorded.elapsedMs : elapsedMs;
  const url = puzzle.shareCode ? shareUrl(puzzle.shareCode) : null;
  // Dailies and shared puzzles have a leaderboard below, which ranks only Google accounts.
  const ranked = isRecorded && (puzzle.dailyDate !== undefined || puzzle.shareCode !== undefined);
  const shareDetails = {
    difficulty: puzzle.difficulty,
    dailyDate: puzzle.dailyDate ?? null,
    elapsedMs: time,
    mistakes: puzzle.solution ? mistakes : null,
    autoNotesUsed,
    penaltyMs,
    hintsUsed,
  };
  const share = shareLine({ ...shareDetails, url });
  // Share taps are counted (analytics), to see whether sharing is what brings players.
  const shared = (method: 'share' | 'copy') =>
    recordEvent('share', { puzzleId: puzzle.apiId, detail: { method, daily: puzzle.dailyDate !== undefined } });

  return (
    <section className="card border-2 border-success bg-base-100 shadow-sm" aria-labelledby="result-title">
      <div className="card-body gap-4 p-4 sm:p-5">
        <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="result-title" className="flex items-center gap-1.5 text-xl font-bold">
            <Trophy className="size-5 text-success" aria-hidden="true" /> Solved!
          </h2>
          {puzzle.dailyDate && (
            <span className="text-sm text-base-content/60">
              Pidoku #{dailyNumber(puzzle.dailyDate)} · {puzzle.difficulty}
            </span>
          )}
        </header>

        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <Stat
            icon={<Timer className="size-4" aria-hidden="true" />}
            label="Time"
            value={formatTime(time)}
            extra={penaltyMs > 0 ? formatPenalty(penaltyMs) : undefined}
            note={penaltyMs > 0 ? `Ranked as ${formatTime(time + penaltyMs)}${timeNote(recorded) ? ` · ${timeNote(recorded)}` : ''}` : timeNote(recorded)}
          />
          {puzzle.solution && (
            <Stat
              icon={<CircleX className="size-4" aria-hidden="true" />}
              label="Mistakes"
              value={String(mistakes)}
              note={penaltyMs > 0 && mistakes > 0 ? formatPenalty(mistakePenaltyMs(mistakes)) : undefined}
            />
          )}
          {hintsUsed > 0 && (
            <Stat
              icon={<Lightbulb className="size-4" aria-hidden="true" />}
              label="Hints"
              value={String(hintsUsed)}
              note={`${hintsUsed === 1 ? 'step' : 'steps'} · ${formatPenalty(penaltyMs - mistakePenaltyMs(mistakes))}`}
            />
          )}
          {canAutoNote(puzzle) && (
            <Stat
              icon={autoNotesUsed ? <Sparkles className="size-4" aria-hidden="true" /> : <PencilLine className="size-4" aria-hidden="true" />}
              label="Notes"
              value={autoNotesUsed ? 'Auto' : 'By hand'}
              note={autoNotesUsed ? 'Used auto notes' : 'No auto notes'}
            />
          )}
          {puzzle.dailyDate && streak && (
            <Stat
              icon={<Flame className="size-4" aria-hidden="true" />}
              label="Streak"
              value={`${streak.current} day${streak.current === 1 ? '' : 's'}`}
              note={`Best ${streak.best}`}
            />
          )}
        </dl>
        {isRecorded && (
          <Link to="/me/stats" className="link link-primary w-fit text-sm">
            How this compares with your other solves
          </Link>
        )}

        {recorded.status === 'unsent' && (
          <p className="flex items-center gap-2 text-sm text-warning">
            <CloudOff className="size-4 shrink-0" aria-hidden="true" />
            Couldn't reach the server, so this solve isn't recorded yet. It'll be sent when you're back online, with its time as you solved it.
          </p>
        )}
        {recorded.status === 'unrecorded' && (
          <p className="flex items-center gap-2 text-sm text-warning">
            {recorded.reason === 'not-started' ? (
              <CloudOff className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
            )}
            {unrecordedMessage(recorded.reason, puzzle.dailyDate !== undefined)}
          </p>
        )}

        {isRecorded && <NamePrompt />}
        <GooglePrompt ranked={ranked} streak={streak?.current ?? 0} onSignedIn={() => setSignIns((n) => n + 1)} />

        <div className="grid gap-2 sm:flex sm:items-end">
          <pre className="min-w-0 flex-1 overflow-x-auto rounded-field bg-base-200 px-3 py-2 font-sans text-sm whitespace-pre-wrap" aria-label="Share line">
            {share}
          </pre>
          <div className="flex flex-wrap justify-end gap-2">
            <ShareButton data={{ text: shareLine({ ...shareDetails, url: null }), ...(url && { url }) }} tone="btn-plain" onShared={() => shared('share')} />
            <CopyButton text={share} onCopied={() => shared('copy')} />
            {puzzle.dailyDate ? (
              <NextDailyButton puzzle={puzzle} onExit={onExit} />
            ) : (
              <button type="button" className="btn btn-sm btn-primary" onClick={onExit}>
                More puzzles
              </button>
            )}
          </div>
        </div>

        {/* The server only breaks a puzzle down once it has the solve. */}
        {isRecorded && puzzle.shareCode && <SolveBreakdown shareCode={puzzle.shareCode} solveLog={solveLog} />}

        {/* Once the solve is saved (or couldn't be), so the player's own time is on it. */}
        {puzzle.dailyDate && dailyDifficulty && recorded.status !== 'saving' && (
          <div className="border-t border-base-300 pt-4">
            <LeaderboardView key={signIns} date={puzzle.dailyDate} difficulty={dailyDifficulty} title="Leaderboard" />
            <Link to={`/leaderboard/${puzzle.dailyDate}?difficulty=${dailyDifficulty}`} className="link link-primary mt-2 inline-block text-sm">
              Today's other leaderboards
            </Link>
          </div>
        )}
        {/* Any other puzzle from the API has a board too: sharing it is a challenge. */}
        {!puzzle.dailyDate && puzzle.shareCode && recorded.status !== 'saving' && (
          <div className="border-t border-base-300 pt-4">
            <LeaderboardView key={signIns} shareCode={puzzle.shareCode} title="Leaderboard" />
            <p className="mt-2 text-sm text-base-content/60">Share it to challenge your friends: they'll see the time to beat.</p>
          </div>
        )}
      </div>
    </section>
  );
}

/** Why a solve won't be recorded, and what that means for the player: nothing to retry. */
function unrecordedMessage(reason: 'not-started' | 'rejected', daily: boolean): string {
  const consequence = daily ? "isn't on the leaderboard and doesn't count toward your streak" : "wasn't saved to your account";
  return reason === 'not-started'
    ? `This solve ${consequence}: the game couldn't reach the server or sign you in when you started the puzzle, so there was no start time to time it from.`
    : `The server didn't accept this solve, so it ${consequence}.`;
}

function timeNote(recorded: Recorded): string | undefined {
  switch (recorded.status) {
    case 'saving':
      return 'Saving…';
    case 'recorded':
      return recorded.late ? 'Saved, sent late' : 'Saved';
    default:
      return undefined;
  }
}

function Stat({ icon, label, value, extra, note }: { icon: ReactNode; label: string; value: string; extra?: string; note?: string }) {
  return (
    <div className="grid gap-0.5">
      <dt className="flex items-center gap-1 text-xs font-semibold tracking-wide text-base-content/60 uppercase">
        {icon} {label}
      </dt>
      <dd className="text-2xl font-bold tabular-nums">
        {value}
        {extra && <span className="ml-1 text-base font-semibold text-warning">{extra}</span>}
      </dd>
      {note && <dd className="text-xs text-base-content/60">{note}</dd>}
    </div>
  );
}
