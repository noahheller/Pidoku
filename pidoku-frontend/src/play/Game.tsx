import { ArrowLeft, Info, Pause, X } from 'lucide-react';
import { useCallback, useReducer, useState } from 'react';
import { Board } from '../board/Board';
import { BoardLayout } from '../board/BoardLayout';
import { Celebration } from '../board/Celebration';
import { Controls } from '../board/Controls';
import { GameStats } from '../board/GameStats';
import { HintBox } from '../board/HintBox';
import { NumberPad } from '../board/NumberPad';
import { RulesHint } from '../board/RulesHint';
import { Shortcuts } from '../board/Shortcuts';
import { useGameKeys } from '../board/useGameKeys';
import { useHints } from '../board/useHints';
import { useLatest } from '../board/useLatest';
import { gameReducer, newGame, type GameAction } from '../game/game';
import { hintHighlight } from '../game/hints';
import { penaltyMs } from '../game/penalties';
import type { PuzzleDef } from '../game/puzzleFile';
import type { TimeToBeat } from '../leaderboard/leaderboardStats';
import { loadProgress, saveProgress } from '../storage/progress';
import { isTutorialSeen } from '../tutorial/storage';
import { Tutorial } from '../tutorial/Tutorial';
import { waitsForStart } from './attempt';
import { Result } from './Result';
import { StartScreen } from './StartScreen';
import { useAbandonedEvent } from './useAbandonedEvent';
import { useAttempt } from './useAttempt';
import { useCelebration } from './useCelebration';
import { useGameClock } from './useGameClock';
import { useLocalCopy } from './useLocalCopy';
import { useMoveLog } from './useMoveLog';
import { useProgressSync } from './useProgressSync';

/** How to open a puzzle (see App's routes). */
export interface PlayOptions {
  /** Played before and being started over: restart the server's clock on any unfinished attempt. */
  replay?: boolean;
  /** Shown above the board, e.g. "You've played every hard puzzle. Here's one again." */
  notice?: string | null;
  /**
   * Someone else's solve, for a puzzle opened from a challenge link or from their puzzle history:
   * the puzzle then waits on a start screen showing it, like a daily, so the race starts when the
   * player is ready. A daily shows it on its own start screen.
   */
  timeToBeat?: TimeToBeat | null;
}

interface GameProps extends PlayOptions {
  puzzle: PuzzleDef;
  onExit: () => void;
}

/**
 * A puzzle, after the tutorial if this browser has never seen it (the first puzzle anyone opens
 * here). Nothing starts, not the clock nor the attempt, until the tutorial is done or skipped.
 */
export function Game(props: GameProps) {
  const [tutorial, setTutorial] = useState(() => !isTutorialSeen());
  if (tutorial) return <Tutorial onDone={() => setTutorial(false)} onBack={props.onExit} doneLabel={`Start ${props.puzzle.name}`} />;
  return <PuzzleGame {...props} />;
}

/**
 * Puts the game together: the rules are game/game.ts's, and each thing that happens around them (the clock,
 * saving, recording, hints) has a hook of its own. The hooks' effects run in the order they're called here,
 * which matters where one says so.
 */
function PuzzleGame({ puzzle, replay = false, notice = null, timeToBeat = null, onExit }: GameProps) {
  const [state, dispatch] = useReducer(gameReducer, puzzle, (p) => newGame(p, loadProgress(p.id)));
  const { mistakes, elapsedMs, completed, autoNotesUsed, hintsUsed, hintPenaltyMs, rules } = state;
  const [ready, setReady] = useState(() => !waitsForStart(puzzle, timeToBeat, loadProgress(puzzle.id)));
  const running = ready && !completed;
  const latest = useLatest(state);

  const localCopy = useLocalCopy({ state, latest, ready });
  // Before the attempt, which reads the log of a solve.
  const log = useMoveLog({ shareCode: puzzle.shareCode, state, ready });
  const attempt = useAttempt({ puzzle, ready, completed, replay, latest, dispatch, log, localCopy });

  const addTime = useCallback((ms: number) => dispatch({ type: 'tick', ms }), []);
  const onClockStop = useCallback(
    (ms: number) => {
      if (latest.current.completed) return;
      addTime(ms);
      // Leaving the game takes it off the page before that time could be saved, so it's saved here.
      const copy = localCopy();
      saveProgress(puzzle.id, { ...copy, elapsedMs: copy.elapsedMs + ms });
    },
    [latest, addTime, localCopy, puzzle.id],
  );
  const flushClock = useGameClock({ running, addTime, onStop: onClockStop });

  useProgressSync({ state, latest, running, attemptId: attempt.id });
  useAbandonedEvent({ puzzle, running, latest });

  const celebration = useCelebration(completed);
  const { onMove } = celebration;
  /** Every move first counts the time up to it, so a solve's time ends at the last digit. */
  const play = useCallback(
    (action: GameAction) => {
      flushClock();
      onMove();
      dispatch(action);
    },
    [flushClock, onMove],
  );
  useGameKeys(rules, ready, play);
  const onSelect = useCallback((index: number) => dispatch({ type: 'select', index }), []);

  const hints = useHints({
    state,
    ask: attempt.hint,
    onHint: (hint) => dispatch({ type: 'hinted', hintsUsed: hint.hintsUsed, hintPenaltyMs: hint.hintPenaltyMs }),
    saveAs: puzzle.id,
  });

  const act = (action: GameAction) => {
    if (action.type === 'restart') {
      log.restarted(puzzle.dailyDate !== undefined);
      // The board is wiped, so the hint goes too; the next one starts at step 1.
      hints.clear();
      attempt.restart();
    }
    play(action);
  };

  // Hints come from the server, and only puzzles from it are ranked.
  const fromApi = puzzle.apiId !== undefined;
  const penalty = fromApi ? penaltyMs(mistakes, hintPenaltyMs) : 0;

  return (
    <main className="mx-auto grid max-w-[1040px] gap-3 px-2 pt-2 pb-6 sm:gap-4 sm:px-4 sm:pt-4 sm:pb-8">
      <header className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          className="back-link btn btn-ghost btn-sm text-primary"
          onClick={onExit}
          title={running ? 'Back to puzzles. Your clock pauses until you come back.' : 'Back to puzzles'}
          aria-label={running ? 'Back to puzzles, pausing your clock' : 'Back to puzzles'}
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" /> Puzzles
        </button>
        <h1 className="flex flex-1 items-center gap-2 text-xl font-bold sm:text-2xl">
          {puzzle.name}
          {puzzle.difficulty && puzzle.difficulty !== puzzle.name && <span className="badge badge-outline badge-sm font-semibold tracking-normal text-base-content/70">{puzzle.difficulty}</span>}
        </h1>
        <GameStats
          className="text-base-content/60"
          elapsedMs={elapsedMs}
          penaltyMs={penalty}
          penaltyNote="added on the leaderboard for mistakes and hints"
          mistakes={puzzle.solution ? mistakes : null}
        />
      </header>

      {notice && <Notice text={notice} />}
      {attempt.synced && <Notice text="Carried on from where you left off on another device." />}

      {!ready && <StartScreen puzzle={puzzle} timeToBeat={timeToBeat} onStart={() => setReady(true)} />}

      {completed && celebration.playing === null && (
        <Result
          puzzle={puzzle}
          elapsedMs={elapsedMs}
          mistakes={mistakes}
          autoNotesUsed={autoNotesUsed}
          hintsUsed={hintsUsed}
          penaltyMs={penalty}
          recorded={attempt.recorded}
          solveLog={log.current}
          onExit={onExit}
        />
      )}

      {ready && (
        <BoardLayout
          board={
            <Board
              state={state}
              onSelect={onSelect}
              highlight={hints.hint && hintHighlight(rules, hints.hint)}
              wave={celebration.playing === 'wave'}
              overlay={celebration.playing && <Celebration kind={celebration.playing} onDone={celebration.end} />}
            />
          }
        >
          <HintBox hints={hints} hintPenaltyMs={hintPenaltyMs} />
          <NumberPad state={state} dispatch={play} />
          <Controls state={state} dispatch={act} onHint={fromApi ? hints.request : undefined} hintBusy={hints.busy} />
          {running && (
            <p className="flex items-center gap-1.5 text-sm text-base-content/60">
              <Pause className="size-4 shrink-0" aria-hidden="true" /> Going back to Puzzles or switching away pauses your clock.
            </p>
          )}
          <RulesHint rules={rules} />
        </BoardLayout>
      )}
      {running && <Shortcuts />}
    </main>
  );
}

function Notice({ text }: { text: string }) {
  const [shown, setShown] = useState(true);
  if (!shown) return null;
  return (
    <div role="status" className="alert alert-soft alert-info">
      <Info className="size-5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
      <button type="button" className="btn btn-ghost btn-xs btn-circle" aria-label="Dismiss" onClick={() => setShown(false)}>
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
