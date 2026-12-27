import { CircleX, Flag, Timer } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { errorMessage } from '../api/http';
import { useLoad } from '../api/useLoad';
import { Board } from '../board/Board';
import { Controls } from '../board/Controls';
import { RulesHint, Shortcuts } from '../board/gameParts';
import { NumberPad } from '../board/NumberPad';
import { useGameKeys } from '../board/useGameKeys';
import { formatPenalty, formatTime } from '../game/format';
import { gameReducer, isLocked, newGame, noteChanges, toSaved, type GameAction, type GameState } from '../game/game';
import { EMPTY, isPlayable } from '../game/rules';
import { loadProgress, saveProgress } from '../storage/progress';
import { Failed, Loading } from '../ui/LoadStatus';
import { fetchCoopPuzzle, placeCoopDigit, updateCoopNotes, type CoopBoard as SharedBoard, type CoopPuzzle, type PartyState } from './api';
import { msSince, partyPuzzleDef } from './party';
import { PartyProgress } from './PartyMembers';
import { useNow } from './useNow';
import type { PartyConnection } from './useParty';

/**
 * Co-op: everyone fills the same boards, one puzzle after another. Each digit goes to the server,
 * which checks it: a right one fills the cell for everybody (polls bring in the others'), a wrong
 * one stays red on this player's board only and counts as their mistake. Notes are each player's
 * own, unless the host chose to share them: then every change to them goes to the server too, and
 * the others' changes come in with the polls.
 */
export function CoopGame({ party, connection, onLeave }: { party: PartyState; connection: PartyConnection; onLeave: () => void }) {
  const position = party.board?.position;
  if (position === undefined) return <Loading />;
  return <CoopPosition key={position} party={party} position={position} connection={connection} onLeave={onLeave} />;
}

function CoopPosition({ party, position, connection, onLeave }: { party: PartyState; position: number; connection: PartyConnection; onLeave: () => void }) {
  const { code } = party;
  const { state, reload } = useLoad(`coop-${code}-${position}`, (signal) => fetchCoopPuzzle(code, position, signal));
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed') return <Failed message={state.message} onRetry={reload} />;
  return <CoopBoard party={party} coop={state.value} connection={connection} onLeave={onLeave} />;
}

/** A digit the player just put down that goes to the server: in an open cell, not as a note. */
function placement(state: GameState, action: GameAction): { cell: number; digit: number } | null {
  if (action.type !== 'input' || state.completed) return null;
  const cell = state.selected;
  if (cell === null || isLocked(state, cell) || !isPlayable(state.rules, action.digit)) return null;
  if (action.asNote ?? state.notesMode) return null;
  // The same digit again clears the cell: nothing to send.
  if (state.values[cell] === action.digit) return null;
  return { cell, digit: action.digit };
}

function CoopBoard({ party, coop, connection, onLeave }: { party: PartyState; coop: CoopPuzzle; connection: PartyConnection; onLeave: () => void }) {
  const { code } = party;
  const sharing = party.sharedNotes === true && coop.board.notes !== null && coop.board.notes !== undefined;
  const [puzzle] = useState(() => partyPuzzleDef(code, coop.position, coop.puzzle));
  const [state, dispatch] = useReducer(gameReducer, puzzle, (p) => {
    const game = gameReducer(newGame(p, loadProgress(p.id)), { type: 'shared', values: coop.board.values });
    // The team's notes, in place of any this browser kept.
    return sharing ? gameReducer(game, { type: 'sharedNotes', from: game.notes, to: coop.board.notes! }) : game;
  });
  const { rules, completed } = state;
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    saveProgress(puzzle.id, toSaved(state));
  }, [puzzle.id, state]);

  // Everyone's digits, as each poll brings them.
  const shared = party.board?.position === coop.position ? party.board.values : null;
  useEffect(() => {
    if (shared) dispatch({ type: 'shared', values: shared });
  }, [shared]);

  // Shared notes: the latest version of them this board has taken in. A newer version comes in as
  // what changed since (see mergeSharedNotes), so a change of this player's still on its way isn't
  // lost; an older one (a poll overtaken by a reply) is ignored.
  const notesSeen = useRef({ notes: coop.board.notes ?? [], version: coop.board.notesVersion ?? 0 });
  const takeNotes = useCallback(
    (board: SharedBoard | null | undefined) => {
      if (!sharing || !board?.notes || board.position !== coop.position || board.notesVersion <= notesSeen.current.version) return;
      dispatch({ type: 'sharedNotes', from: notesSeen.current.notes, to: board.notes });
      notesSeen.current = { notes: board.notes, version: board.notesVersion };
    },
    [sharing, coop.position],
  );
  useEffect(() => takeNotes(party.board), [party.board, takeNotes]);

  const [sendError, setSendError] = useState<string | null>(null);
  const { refresh, offsetMs } = connection;
  // A change of this player's to the shared notes goes to the server. (A digit placed clears notes
  // there as it does here, so only changes from note moves, Erase, Undo and Auto notes are sent.)
  const shareNotes = useCallback(
    (before: GameState, after: GameState) => {
      const changes = noteChanges(before.notes, after.notes);
      if (changes.length === 0) return;
      updateCoopNotes(code, coop.position, changes)
        .then((board) => {
          setSendError(null);
          takeNotes(board);
        })
        .catch((e: unknown) => {
          // Not shared, so not kept: take it back off this board too.
          setSendError(`${errorMessage(e)} Your note wasn't shared.`);
          dispatch({ type: 'sharedNotes', from: after.notes, to: before.notes });
        });
    },
    [code, coop.position, takeNotes],
  );
  const play = useCallback(
    (action: GameAction) => {
      const before = stateRef.current;
      const placed = placement(before, action);
      dispatch(action);
      if (!placed) {
        if (sharing) shareNotes(before, gameReducer(before, action));
        return;
      }
      placeCoopDigit(code, coop.position, placed.cell, placed.digit)
        .then((result) => {
          setSendError(null);
          dispatch({ type: 'shared', values: result.board.values });
          takeNotes(result.board);
          if (result.board.completedAt !== null) refresh();
        })
        .catch((e: unknown) => {
          // Not on the shared board: take it back off this one, so it isn't mistaken for placed.
          setSendError(`${errorMessage(e)} Your ${placed.digit} wasn't placed.`);
          // (A right digit is locked against Erase, so the board is reloaded without it.)
          const current = stateRef.current;
          if (current.values[placed.cell] === placed.digit) {
            const values = current.values.map((v, i) => (i === placed.cell ? EMPTY : v));
            dispatch({ type: 'load', progress: { ...toSaved(current), values } });
          }
        });
    },
    [code, coop.position, refresh, sharing, takeNotes, shareNotes],
  );
  useGameKeys(rules, !completed, play);
  const onSelect = useCallback((index: number) => dispatch({ type: 'select', index }), []);

  const now = useNow(1000, party.status === 'running');
  const elapsed = party.startsAt ? msSince(party.startsAt, now, offsetMs) : 0;
  const mistakes = party.members.reduce((n, m) => n + m.mistakes, 0);
  const penalty = party.members.reduce((n, m) => n + m.penaltyMs, 0);

  const leave = () => {
    if (confirm('Leave this party? Your team carries on without you, and you can’t come back.')) onLeave();
  };

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="flex-1 text-lg font-bold">
          Puzzle {coop.position} of {coop.count}
          <span className="ml-2 badge badge-outline badge-sm font-semibold text-base-content/70">{puzzle.difficulty}</span>
        </h2>
        <div className="flex gap-4 text-base-content/70 tabular-nums" aria-live="off">
          <span className="flex items-center gap-1" title="Team time">
            <Timer className="size-4 shrink-0" aria-hidden="true" /> {formatTime(elapsed)}
          </span>
          {penalty > 0 && (
            <span className="-ml-3 text-warning" title="Penalty">
              {formatPenalty(penalty)}
              <span className="sr-only"> added for the team's mistakes</span>
            </span>
          )}
          <span className="flex items-center gap-1" title="Team mistakes">
            <CircleX className="size-4 shrink-0" aria-hidden="true" /> {mistakes}
          </span>
        </div>
      </div>
      {sendError && (
        <div role="alert" className="alert alert-soft alert-warning">
          {sendError}
        </div>
      )}
      <div className="flex flex-wrap items-start justify-center gap-6">
        <Board state={state} onSelect={onSelect} />
        <div className="grid w-full gap-4 sm:w-[min(100%,360px)]">
          <NumberPad state={state} dispatch={play} />
          <Controls state={state} dispatch={play} restart={false} />
          <PartyProgress party={party} />
          <p className="text-sm text-base-content/60">
            Right digits show up for everyone. Wrong ones stay on your board and add to the team's time.{' '}
            {sharing ? 'Notes are shared: everyone sees and edits the same ones.' : 'Your notes are yours alone.'}
          </p>
          <button type="button" className="btn btn-ghost btn-sm w-fit text-base-content/70" onClick={leave}>
            <Flag className="size-4" aria-hidden="true" /> Leave
          </button>
          <RulesHint rules={rules} />
        </div>
      </div>
      {!completed && <Shortcuts />}
    </div>
  );
}
